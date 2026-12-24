package receipts

import (
	"context"
	"errors"
	"io"

	"github.com/google/uuid"

	"github.com/enesoglu/receipt-tracker/internal/apperr"
	"github.com/enesoglu/receipt-tracker/internal/db/sqlc"
)

// Image is a private stream; its caller must close Body.
type Image struct {
	Body        io.ReadCloser
	ContentType string
	Size        int64
}

// OpenImage checks receipt ownership before opening a display or original image.
func (s *Service) OpenImage(ctx context.Context, userID, receiptID, imageID uuid.UUID, original bool) (Image, error) {
	image, err := sqlc.New(s.db).GetOwnedReceiptImage(ctx, sqlc.GetOwnedReceiptImageParams{UserID: userID, ReceiptID: receiptID, ImageID: imageID})
	if err != nil {
		return Image{}, classify(err)
	}
	ref, contentType, size := image.StorageRef, image.ContentType, image.SizeBytes
	if original {
		if image.OriginalRef == nil {
			return Image{}, apperr.New(apperr.NotFound, "original image not found")
		}
		ref, contentType, size = *image.OriginalRef, *image.OriginalContentType, *image.OriginalSizeBytes
	}
	if s.images == nil {
		return Image{}, apperr.New(apperr.Unavailable, "image storage is unavailable")
	}
	body, err := s.images.Open(ctx, ref)
	if err != nil {
		return Image{}, storageError(err)
	}
	return Image{Body: body, ContentType: contentType, Size: size}, nil
}

func storageError(err error) error {
	if errors.Is(err, apperr.NotFound) {
		return err
	}
	return apperr.Wrap(apperr.Unavailable, "image storage is unavailable", err)
}

// Delete removes the receipt's jobs and rows, then its stored display and
// original objects. The rows are committed first: a storage failure
// afterwards leaves an unreferenced object, which is logged, never a
// receipt whose images are already gone. Receipts flagged as a possible
// duplicate of it are checked again in the same transaction.
func (s *Service) Delete(ctx context.Context, userID, receiptID uuid.UUID) error {
	var images []sqlc.ReceiptImage
	err := s.transaction(ctx, func(q *unit) error {
		if _, err := q.LockReviewReceipt(ctx, sqlc.LockReviewReceiptParams{UserID: userID, ReceiptID: receiptID}); err != nil {
			return err
		}
		before, err := loadDetail(ctx, q.Queries, userID, receiptID)
		if err != nil {
			return err
		}
		// Without a store the objects could never be removed later, so
		// the receipt stays until storage is configured.
		if len(before.Images) > 0 && s.images == nil {
			return apperr.New(apperr.Unavailable, "image storage is unavailable")
		}
		images = before.Images
		if err := q.DeleteReceiptJobs(ctx, sqlc.DeleteReceiptJobsParams{UserID: userID.String(), ReceiptID: receiptID.String()}); err != nil {
			return err
		}
		if err := q.DeleteReceiptData(ctx, sqlc.DeleteReceiptDataParams{UserID: userID, ReceiptID: receiptID}); err != nil {
			return err
		}
		if err := s.recheckDuplicates(ctx, q, userID, receiptID); err != nil {
			return err
		}
		return s.audit(ctx, q, userID, "receipt", receiptID, "deleted", before, nil)
	})
	if err != nil {
		return err
	}
	// The receipt is gone for the user already; a client that hangs up now
	// must not stop the cleanup halfway.
	cleanup := context.WithoutCancel(ctx)
	for _, image := range images {
		refs := []string{image.StorageRef}
		if image.OriginalRef != nil {
			refs = append(refs, *image.OriginalRef)
		}
		for i, ref := range refs {
			if err := s.images.Delete(cleanup, ref); err != nil && !errors.Is(err, apperr.NotFound) {
				// The error text names the object, so only ids are logged.
				s.logger.Warn("delete receipt image failed", "user_id", userID, "receipt_id", receiptID, "image_id", image.ID, "original", i > 0)
			}
		}
	}
	return nil
}

// recheckDuplicates re-evaluates the receipts whose open duplicate flag
// names the deleted receipt. The flag closes, unless another receipt is
// still a possible duplicate: then a new flag names that one.
func (s *Service) recheckDuplicates(ctx context.Context, q *unit, userID, deletedID uuid.UUID) error {
	flagged, err := q.ListReceiptsFlaggedAsDuplicateOf(ctx, sqlc.ListReceiptsFlaggedAsDuplicateOfParams{UserID: userID, OtherReceiptID: deletedID.String()})
	if err != nil {
		return err
	}
	for _, id := range flagged {
		if _, err := q.LockReviewReceipt(ctx, sqlc.LockReviewReceiptParams{UserID: userID, ReceiptID: id}); err != nil {
			return err
		}
		if err := s.refresh(ctx, q, userID, id, nil, nil, nil); err != nil {
			return err
		}
	}
	return nil
}
