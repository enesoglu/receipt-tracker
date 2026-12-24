package drive

import (
	"context"
	"io"
	"net/http"
	"time"
)

// googleTimeout is the limit of one Google request, except that a file
// download is limited only until its response starts.
const googleTimeout = 30 * time.Second

// newClient returns the HTTP client for Google. It sets no total timeout of
// its own: that would also cut off a large image or backup that is still
// being passed on to a slow reader.
func newClient(timeout time.Duration) *http.Client {
	base := http.DefaultTransport.(*http.Transport).Clone()
	base.ResponseHeaderTimeout = timeout
	return &http.Client{Transport: &timeoutTransport{base: base, timeout: timeout}}
}

type timeoutTransport struct {
	base    http.RoundTripper
	timeout time.Duration
}

// RoundTrip bounds every request but a media download, whose response the
// caller reads at its own pace under its own context.
func (t *timeoutTransport) RoundTrip(r *http.Request) (*http.Response, error) {
	if r.Method == http.MethodGet && r.URL.Query().Get("alt") == "media" {
		return t.base.RoundTrip(r)
	}
	ctx, cancel := context.WithTimeout(r.Context(), t.timeout)
	response, err := t.base.RoundTrip(r.WithContext(ctx))
	if err != nil {
		cancel()
		return nil, err
	}
	response.Body = &cancelingBody{ReadCloser: response.Body, cancel: cancel}
	return response, nil
}

// cancelingBody releases the request's deadline once its body is closed.
type cancelingBody struct {
	io.ReadCloser
	cancel context.CancelFunc
}

func (b *cancelingBody) Close() error {
	defer b.cancel()
	return b.ReadCloser.Close()
}
