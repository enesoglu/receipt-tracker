package receipts

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/go-cmp/cmp"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/enesoglu/receipt-tracker/internal/apperr"
	"github.com/enesoglu/receipt-tracker/internal/db/dbtest"
	"github.com/enesoglu/receipt-tracker/internal/db/sqlc"
	"github.com/enesoglu/receipt-tracker/internal/extract"
	"github.com/enesoglu/receipt-tracker/internal/paging"
)

// pageRows returns n page rows with distinct keys in list order.
func pageRows(n int) []sqlc.PageReceiptIDsRow {
	created := time.Date(2026, 11, 19, 12, 0, 0, 0, time.UTC)
	rows := make([]sqlc.PageReceiptIDsRow, n)
	for i := range rows {
		rows[i] = sqlc.PageReceiptIDsRow{ID: uuid.New(), CreatedAt: created.Add(-time.Duration(i) * time.Minute)}
	}
	return rows
}

// loaderWithout loads every row as a summary except the deleted ones,
// which answer the way a missing row does.
func loaderWithout(deleted ...uuid.UUID) func(uuid.UUID) (Summary, error) {
	return func(id uuid.UUID) (Summary, error) {
		for _, d := range deleted {
			if id == d {
				return Summary{}, pgx.ErrNoRows
			}
		}
		return Summary{Receipt: sqlc.Receipt{ID: id}}, nil
	}
}

func summaryIDs(items []Summary) []uuid.UUID {
	ids := []uuid.UUID{}
	for _, item := range items {
		ids = append(ids, item.Receipt.ID)
	}
	return ids
}

func TestCollectPage_SkipsReceiptsDeletedAfterThePageQuery(t *testing.T) {
	const scope = "receipts-scope"
	rows := pageRows(4) // a page of three and one row that says more follow
	tests := []struct {
		name    string
		deleted []uuid.UUID
		want    []uuid.UUID
	}{
		{"none deleted", nil, []uuid.UUID{rows[0].ID, rows[1].ID, rows[2].ID}},
		{"middle deleted", []uuid.UUID{rows[1].ID}, []uuid.UUID{rows[0].ID, rows[2].ID}},
		{"last deleted", []uuid.UUID{rows[2].ID}, []uuid.UUID{rows[0].ID, rows[1].ID}},
		{"whole page deleted", []uuid.UUID{rows[0].ID, rows[1].ID, rows[2].ID}, []uuid.UUID{}},
		{"row past the page deleted", []uuid.UUID{rows[3].ID}, []uuid.UUID{rows[0].ID, rows[1].ID, rows[2].ID}},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			page, err := collectPage(rows, 3, scope, loaderWithout(test.deleted...))
			if err != nil {
				t.Fatalf("collectPage: %v", err)
			}
			if diff := cmp.Diff(test.want, summaryIDs(page.Items)); diff != "" {
				t.Errorf("items (-want +got):\n%s", diff)
			}
			if page.NextCursor == nil {
				t.Fatal("next cursor missing although a row follows the page")
			}
			// The next page starts after the page's last row even when
			// that row is gone, so nothing is repeated or skipped.
			cursor, err := paging.Decode(*page.NextCursor, scope)
			if err != nil {
				t.Fatal(err)
			}
			if cursor.ID != rows[2].ID || !cursor.Created.Equal(rows[2].CreatedAt) || cursor.Date != nil {
				t.Errorf("cursor = %s at %s, want %s at %s", cursor.ID, cursor.Created, rows[2].ID, rows[2].CreatedAt)
			}
		})
	}
}

func TestCollectPage_LastPageHasNoCursor(t *testing.T) {
	rows := pageRows(2)
	page, err := collectPage(rows, 3, "receipts-scope", loaderWithout(rows[1].ID))
	if err != nil {
		t.Fatalf("collectPage: %v", err)
	}
	if diff := cmp.Diff([]uuid.UUID{rows[0].ID}, summaryIDs(page.Items)); diff != "" {
		t.Errorf("items (-want +got):\n%s", diff)
	}
	if page.NextCursor != nil {
		t.Errorf("next cursor on the last page: %s", *page.NextCursor)
	}
}

func TestCollectPage_OtherLoadErrorsFailThePage(t *testing.T) {
	outage := errors.New("synthetic database outage")
	_, err := collectPage(pageRows(1), 3, "receipts-scope", func(uuid.UUID) (Summary, error) {
		return Summary{}, outage
	})
	if !errors.Is(err, outage) || errors.Is(err, apperr.NotFound) {
		t.Fatalf("collectPage error = %v, want the load error", err)
	}
}

// countingDB counts the queries a read sends.
type countingDB struct {
	*pgxpool.Pool
	queries int
}

func (db *countingDB) Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error) {
	db.queries++
	return db.Pool.Query(ctx, sql, args...)
}

func (db *countingDB) QueryRow(ctx context.Context, sql string, args ...any) pgx.Row {
	db.queries++
	return db.Pool.QueryRow(ctx, sql, args...)
}

func TestGet_QueryCountDoesNotGrowWithTheLines(t *testing.T) {
	pool := dbtest.New(t)
	q := sqlc.New(pool)
	now := time.Date(2026, 11, 19, 12, 0, 0, 0, time.UTC)
	user := resolutionUser(t, q, "query-count@example.com")
	db := &countingDB{Pool: pool}
	service := New(db, func() time.Time { return now })
	names := []string{"BREAD", "MILK", "SOAP", "BREAD", "OLIVES"}
	counts := map[int]int{}
	for _, size := range []int{1, len(names)} {
		result := storeResult("Synthetic Market", "", .9)
		for _, name := range names[:size] {
			result.Lines = append(result.Lines, extract.Line{Name: extract.Field[string]{Value: name, Confidence: .9, Found: true}, Confidence: .9})
		}
		id := queuedReceipt(t, q, user, now)
		if err := service.ApplyResult(t.Context(), user, id, result); err != nil {
			t.Fatal(err)
		}
		db.queries = 0
		d, err := service.Get(t.Context(), user, id)
		if err != nil {
			t.Fatal(err)
		}
		counts[size] = db.queries
		var got []string
		for _, l := range d.Lines {
			if l.Product == nil {
				t.Fatalf("line %q has no product", l.Item.Name)
			}
			got = append(got, l.Product.CanonicalName)
		}
		if diff := cmp.Diff(names[:size], got); diff != "" {
			t.Errorf("products by line (-want +got):\n%s", diff)
		}
	}
	if counts[1] != counts[len(names)] {
		t.Errorf("queries = %d for one line and %d for %d lines, want the same", counts[1], counts[len(names)], len(names))
	}
}
