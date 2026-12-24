package drive

import (
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	gdrive "google.golang.org/api/drive/v3"
	"google.golang.org/api/option"
)

func TestClient_LimitsCallsButNotTheLengthOfADownload(t *testing.T) {
	const timeout = 200 * time.Millisecond
	stop := make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/files/silent" {
			// The response never starts.
			<-stop
			return
		}
		// The response starts at once and takes longer than the limit.
		_, _ = io.WriteString(w, `{"id":`)
		_ = http.NewResponseController(w).Flush()
		select {
		case <-stop:
		case <-time.After(3 * timeout):
		}
		_, _ = io.WriteString(w, `"slow"}`)
	}))
	t.Cleanup(server.Close)
	t.Cleanup(func() { close(stop) })
	api, err := gdrive.NewService(t.Context(), option.WithHTTPClient(newClient(timeout)), option.WithEndpoint(server.URL))
	if err != nil {
		t.Fatal(err)
	}
	store := newStore(api, "synthetic-root")

	body, err := store.Open(t.Context(), "slow")
	if err != nil {
		t.Fatalf("open a slow download: %v", err)
	}
	data, err := io.ReadAll(body)
	if closeErr := body.Close(); err != nil || closeErr != nil || string(data) != `{"id":"slow"}` {
		t.Errorf("slow download = %q, %v, %v, want the whole file", data, err, closeErr)
	}
	if body, err := store.Open(t.Context(), "silent"); err == nil {
		_ = body.Close()
		t.Error("a download that never starts was not limited")
	}
	if _, err := api.Files.Get("slow").Context(t.Context()).Do(); err == nil {
		t.Error("an ordinary call outlived the limit")
	}
}
