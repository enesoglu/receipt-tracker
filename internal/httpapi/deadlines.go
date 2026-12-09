package httpapi

import (
	"context"
	"net/http"
	"time"
)

// uploadTimeout replaces the server's read and write timeouts for one
// upload: four photos of 15 MB take minutes on a phone connection, and
// converting four HEIC photos one at a time takes about a minute. The
// optional `original` part needs no more time: it is valid beside exactly
// one file, so it never multiplies the work of a full request.
const uploadTimeout = 10 * time.Minute

// imageWriteTimeout replaces the server's write timeout for one image
// response: an original of up to 15 MB streamed to a phone on a slow
// connection takes minutes. The request itself is small, so its read
// deadline stays at the server's default.
const imageWriteTimeout = 10 * time.Minute

// transferDeadlines extends the connection deadlines of the operations that
// move whole photos beyond the server's defaults, which suit small JSON
// requests.
func transferDeadlines(next StrictHandlerFunc, operationID string) StrictHandlerFunc {
	var read, write time.Duration
	switch operationID {
	case "UploadReceipts":
		read, write = uploadTimeout, uploadTimeout
	case "GetReceiptImage":
		write = imageWriteTimeout
	default:
		return next
	}
	return func(ctx context.Context, w http.ResponseWriter, r *http.Request, request any) (any, error) {
		controller := http.NewResponseController(w)
		now := time.Now()
		// A writer that cannot change deadlines, as in tests, keeps the
		// defaults.
		if read > 0 {
			_ = controller.SetReadDeadline(now.Add(read))
		}
		_ = controller.SetWriteDeadline(now.Add(write))
		return next(ctx, w, r, request)
	}
}
