package receipts

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/google/go-cmp/cmp"
	"github.com/google/uuid"
	"github.com/shopspring/decimal"

	"github.com/enesoglu/receipt-tracker/internal/apperr"
	"github.com/enesoglu/receipt-tracker/internal/db/dbtest"
	"github.com/enesoglu/receipt-tracker/internal/db/sqlc"
	"github.com/enesoglu/receipt-tracker/internal/extract"
	"github.com/enesoglu/receipt-tracker/internal/jobs"
)

// failingDeleteStore holds objects and fails to delete the refs in fail.
type failingDeleteStore struct {
	objects map[string]bool
	fail    map[string]bool
	deleted []string
}

func (s *failingDeleteStore) Put(context.Context, string, io.Reader, int64, string) (string, error) {
	return "", errors.New("not used")
}

func (s *failingDeleteStore) Open(context.Context, string) (io.ReadCloser, error) {
	return nil, errors.New("not used")
}

func (s *failingDeleteStore) Delete(_ context.Context, ref string) error {
	if s.fail[ref] {
		return apperr.Wrap(apperr.Unavailable, "synthetic storage outage", errors.New("remove "+ref))
	}
	if !s.objects[ref] {
		return apperr.NotFound
	}
	delete(s.objects, ref)
	s.deleted = append(s.deleted, ref)
	return nil
}

func TestDelete_StorageFailureAfterCommitStillDeletesReceipt(t *testing.T) {
	pool := dbtest.New(t)
	q := sqlc.New(pool)
	now := time.Date(2026, 11, 19, 12, 0, 0, 0, time.UTC)
	userID, id := newReviewTestReceipt(t, q, now)
	display := userID.String() + "/" + id.String() + "/display.jpg"
	original := display + ".heic"
	kind, size := "image/heic", int64(14)
	if err := q.CreateReceiptImage(t.Context(), sqlc.CreateReceiptImageParams{
		ID: uuid.New(), UserID: userID, ReceiptID: id, Sha256: bytes.Repeat([]byte{1}, 32), ContentType: "image/jpeg", SizeBytes: 13,
		StorageBackend: "local", StorageRef: display, OriginalRef: &original, OriginalContentType: &kind, OriginalSizeBytes: &size, Now: now,
	}); err != nil {
		t.Fatal(err)
	}
	if _, err := jobs.Enqueue(t.Context(), pool, jobs.KindExtractReceipt, jobs.ExtractReceipt{UserID: userID, ReceiptID: id}, now); err != nil {
		t.Fatal(err)
	}
	// The display image goes; the original's delete fails after the rows
	// are committed.
	store := &failingDeleteStore{objects: map[string]bool{display: true, original: true}, fail: map[string]bool{original: true}}
	var logs bytes.Buffer
	service := New(pool, func() time.Time { return now }, Options{Images: store, Logger: slog.New(slog.NewJSONHandler(&logs, nil))})

	if err := service.Delete(t.Context(), userID, id); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	if _, err := service.Get(t.Context(), userID, id); !errors.Is(err, apperr.NotFound) {
		t.Fatalf("Get after delete error = %v, want not found", err)
	}
	if diff := cmp.Diff([]string{display}, store.deleted); diff != "" {
		t.Errorf("deleted objects (-want +got):\n%s", diff)
	}
	var jobCount int
	if err := pool.QueryRow(t.Context(), "SELECT count(*) FROM jobs").Scan(&jobCount); err != nil {
		t.Fatal(err)
	}
	if jobCount != 0 {
		t.Errorf("jobs = %d, want none", jobCount)
	}
	lines := strings.Split(strings.TrimSpace(logs.String()), "\n")
	if len(lines) != 1 {
		t.Fatalf("log lines = %d, want one per failed object:\n%s", len(lines), logs.String())
	}
	for _, want := range []string{`"user_id":"` + userID.String() + `"`, `"receipt_id":"` + id.String() + `"`, `"original":true`} {
		if !strings.Contains(lines[0], want) {
			t.Errorf("log line misses %s: %s", want, lines[0])
		}
	}
	if strings.Contains(lines[0], "display.jpg") {
		t.Errorf("log line names the stored object: %s", lines[0])
	}
}

func TestDelete_WithoutImageStorageKeepsReceiptWithImages(t *testing.T) {
	pool := dbtest.New(t)
	q := sqlc.New(pool)
	now := time.Date(2026, 11, 19, 12, 0, 0, 0, time.UTC)
	userID, id := newReviewTestReceipt(t, q, now)
	if err := q.CreateReceiptImage(t.Context(), sqlc.CreateReceiptImageParams{
		ID: uuid.New(), UserID: userID, ReceiptID: id, Sha256: bytes.Repeat([]byte{2}, 32), ContentType: "image/jpeg", SizeBytes: 13,
		StorageBackend: "local", StorageRef: "display.jpg", Now: now,
	}); err != nil {
		t.Fatal(err)
	}
	service := New(pool, func() time.Time { return now })

	if err := service.Delete(t.Context(), userID, id); !errors.Is(err, apperr.Unavailable) {
		t.Fatalf("Delete error = %v, want unavailable", err)
	}
	if _, err := service.Get(t.Context(), userID, id); err != nil {
		t.Fatalf("receipt removed although its images cannot be: %v", err)
	}
}

func TestDelete_RechecksReceiptsFlaggedAsItsDuplicate(t *testing.T) {
	pool := dbtest.New(t)
	q := sqlc.New(pool)
	now := time.Date(2026, 11, 19, 12, 0, 0, 0, time.UTC)
	alice, bob := resolutionUser(t, q, "duplicate-alice@example.com"), resolutionUser(t, q, "duplicate-bob@example.com")
	service := New(pool, func() time.Time { return now })
	seed := func(user uuid.UUID) uuid.UUID {
		t.Helper()
		if _, err := q.UpsertExtractedStore(t.Context(), sqlc.UpsertExtractedStoreParams{UserID: user, Name: "Synthetic Market", NormalizedName: "synthetic market", Now: now}); err != nil {
			t.Fatal(err)
		}
		amount := extract.Field[decimal.Decimal]{Value: decimal.New(10, 0), Confidence: .9, Found: true}
		result := storeResult("Synthetic Market", "", .9)
		result.Date = extract.Field[time.Time]{Value: now.Truncate(24 * time.Hour), Confidence: .9, Found: true}
		result.Total = amount
		result.Lines = []extract.Line{{Name: extract.Field[string]{Value: "BREAD", Confidence: .9, Found: true}, Total: amount, Confidence: .9}}
		id := queuedReceipt(t, q, user, now)
		if err := service.ApplyResult(t.Context(), user, id, result); err != nil {
			t.Fatal(err)
		}
		return id
	}
	// others returns the receipts named by the open duplicate flags of id.
	others := func(user, id uuid.UUID) []uuid.UUID {
		t.Helper()
		var ids []uuid.UUID
		for _, f := range flagsOfKind(t, q, user, id, "possible_duplicate") {
			if f.ResolvedAt != nil {
				continue
			}
			var detail struct{ OtherReceiptID uuid.UUID }
			if err := json.Unmarshal(f.Detail, &detail); err != nil {
				t.Fatal(err)
			}
			ids = append(ids, detail.OtherReceiptID)
		}
		return ids
	}
	status := func(user, id uuid.UUID) string {
		t.Helper()
		d, err := service.Get(t.Context(), user, id)
		if err != nil {
			t.Fatal(err)
		}
		return d.Receipt.Status
	}

	first, kept := seed(alice), seed(alice)
	if diff := cmp.Diff([]uuid.UUID{first}, others(alice, kept)); diff != "" {
		t.Fatalf("flag before the delete (-want +got):\n%s", diff)
	}
	third := seed(alice)
	// Bob's flag names Alice's receipt only to prove that it is not touched.
	bobs := seed(bob)
	detail, err := json.Marshal(map[string]uuid.UUID{"otherReceiptId": first})
	if err != nil {
		t.Fatal(err)
	}
	if err := q.InsertReviewFlag(t.Context(), sqlc.InsertReviewFlagParams{UserID: bob, ReceiptID: bobs, Kind: "possible_duplicate", Detail: detail, Now: now}); err != nil {
		t.Fatal(err)
	}

	if err := service.Delete(t.Context(), alice, first); err != nil {
		t.Fatal(err)
	}
	if diff := cmp.Diff([]uuid.UUID{third}, others(alice, kept)); diff != "" {
		t.Errorf("flag while a third copy remains (-want +got):\n%s", diff)
	}
	if err := service.Delete(t.Context(), alice, third); err != nil {
		t.Fatal(err)
	}
	if got := others(alice, kept); len(got) != 0 {
		t.Errorf("open duplicate flags = %v, want none after the last copy is gone", got)
	}
	if got := status(alice, kept); got != "ready" {
		t.Errorf("status = %s, want ready", got)
	}
	if diff := cmp.Diff([]uuid.UUID{first}, others(bob, bobs)); diff != "" {
		t.Errorf("bob's flag changed (-want +got):\n%s", diff)
	}
}
