package httpapi

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

// deadlineWriter records the deadlines http.ResponseController sets.
type deadlineWriter struct {
	*httptest.ResponseRecorder
	read, write time.Time
}

func (w *deadlineWriter) SetReadDeadline(t time.Time) error  { w.read = t; return nil }
func (w *deadlineWriter) SetWriteDeadline(t time.Time) error { w.write = t; return nil }

func TestTransferDeadlines_ExtendOnlyPhotoTransfers(t *testing.T) {
	next := func(context.Context, http.ResponseWriter, *http.Request, any) (any, error) { return nil, nil }
	for _, tt := range []struct {
		operation   string
		read, write time.Duration
	}{
		{"UploadReceipts", uploadTimeout, uploadTimeout},
		{"GetReceiptImage", 0, imageWriteTimeout},
		{"ListReceipts", 0, 0},
		{"GetReceipt", 0, 0},
	} {
		w := &deadlineWriter{ResponseRecorder: httptest.NewRecorder()}
		r := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/v1/receipts", nil)
		before := time.Now()
		if _, err := transferDeadlines(next, tt.operation)(t.Context(), w, r, nil); err != nil {
			t.Fatalf("%s: %v", tt.operation, err)
		}
		check := func(kind string, got time.Time, want time.Duration) {
			t.Helper()
			if want == 0 {
				if !got.IsZero() {
					t.Errorf("%s: %s deadline set to %v, want unchanged", tt.operation, kind, got)
				}
				return
			}
			if got.Before(before.Add(want)) {
				t.Errorf("%s: %s deadline %v, want at least %v from now", tt.operation, kind, got, want)
			}
		}
		check("read", w.read, tt.read)
		check("write", w.write, tt.write)
	}
}
