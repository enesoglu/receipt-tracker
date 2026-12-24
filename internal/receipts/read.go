package receipts

import (
	"bytes"
	"context"
	"errors"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/enesoglu/receipt-tracker/internal/apperr"
	"github.com/enesoglu/receipt-tracker/internal/db/sqlc"
	"github.com/enesoglu/receipt-tracker/internal/paging"
)

// Summary is the receipt information shown in a list.
type (
	Summary struct {
		Receipt   sqlc.Receipt
		Store     *sqlc.Store
		OpenFlags int
	}
	// Line includes the linked product, when matching has chosen one.
	Line struct {
		Item    sqlc.LineItem
		Product *sqlc.Product
	}
	// Detail is the receipt with its lines, open flags and image metadata.
	Detail struct {
		Summary
		Lines  []Line
		Flags  []sqlc.ReviewFlag
		Images []sqlc.ReceiptImage
	}
	// Filter selects receipts in purchase-date order.
	Filter struct {
		IDs        []uuid.UUID
		Status     string
		Month      string
		StoreID    uuid.NullUUID
		CategoryID uuid.NullUUID
		Group      string
		Search     string
		Limit      int
		Cursor     string
	}
	// Page is one page of receipt summaries.
	Page struct {
		Items      []Summary
		NextCursor *string
	}
)

// Get returns a receipt only when it belongs to userID.
func (s *Service) Get(ctx context.Context, userID, receiptID uuid.UUID) (Detail, error) {
	d, err := loadDetail(ctx, sqlc.New(s.db), userID, receiptID)
	return d, classify(err)
}

func loadSummary(ctx context.Context, q *sqlc.Queries, userID, receiptID uuid.UUID) (Summary, error) {
	r, err := q.GetReviewReceipt(ctx, sqlc.GetReviewReceiptParams{UserID: userID, ReceiptID: receiptID})
	if err != nil {
		return Summary{}, err
	}
	summary := Summary{Receipt: r}
	if r.StoreID.Valid {
		store, err := q.GetReceiptStore(ctx, sqlc.GetReceiptStoreParams{UserID: userID, StoreID: r.StoreID.UUID})
		if err != nil {
			return Summary{}, err
		}
		summary.Store = &store
	}
	flags, err := q.GetReceiptFlags(ctx, sqlc.GetReceiptFlagsParams{UserID: userID, ReceiptID: receiptID})
	if err != nil {
		return Summary{}, err
	}
	for _, f := range flags {
		if f.ResolvedAt == nil {
			summary.OpenFlags++
		}
	}
	return summary, nil
}

func loadDetail(ctx context.Context, q *sqlc.Queries, userID, receiptID uuid.UUID) (Detail, error) {
	summary, err := loadSummary(ctx, q, userID, receiptID)
	if err != nil {
		return Detail{}, err
	}
	d := Detail{Summary: summary, Lines: []Line{}, Flags: []sqlc.ReviewFlag{}}
	lines, err := q.ListReceiptLines(ctx, sqlc.ListReceiptLinesParams{UserID: userID, ReceiptID: receiptID})
	if err != nil {
		return Detail{}, err
	}
	// One query for all lines: a review page loads up to 50 receipts.
	products, err := q.ListReceiptProducts(ctx, sqlc.ListReceiptProductsParams{UserID: userID, ReceiptID: receiptID})
	if err != nil {
		return Detail{}, err
	}
	byID := make(map[uuid.UUID]sqlc.Product, len(products))
	for _, p := range products {
		byID[p.ID] = p
	}
	for _, l := range lines {
		line := Line{Item: l}
		if l.ProductID.Valid {
			product, found := byID[l.ProductID.UUID]
			if !found {
				// Merged away between the two queries.
				return Detail{}, pgx.ErrNoRows
			}
			line.Product = &product
		}
		d.Lines = append(d.Lines, line)
	}
	flags, err := q.GetReceiptFlags(ctx, sqlc.GetReceiptFlagsParams{UserID: userID, ReceiptID: receiptID})
	if err != nil {
		return Detail{}, err
	}
	for _, f := range flags {
		if f.ResolvedAt == nil {
			d.Flags = append(d.Flags, f)
		}
	}
	d.Images, err = q.ListReceiptImages(ctx, sqlc.ListReceiptImagesParams{UserID: userID, ReceiptID: receiptID})
	return d, err
}

// List returns a cursor page with every query scoped to userID.
func (s *Service) List(ctx context.Context, userID uuid.UUID, f Filter) (Page, error) {
	limit, err := paging.Limit(f.Limit)
	if err != nil {
		return Page{}, err
	}
	if len(f.IDs) > 100 || utf8.RuneCountInString(f.Search) > 100 || strings.ContainsRune(f.Search, 0) {
		return Page{}, apperr.New(apperr.Invalid, "invalid receipt filters")
	}
	if f.Status != "" && !validStatus(f.Status) {
		return Page{}, apperr.New(apperr.Invalid, "invalid receipt status")
	}
	if f.Group != "" && !validGroup(f.Group) {
		return Page{}, apperr.New(apperr.Invalid, "invalid receipt group").WithField("group", "must be one of unallocated, discounts, uncategorised, no-store")
	}
	f.Search = strings.TrimSpace(f.Search)
	p := sqlc.PageReceiptIDsParams{UserID: userID, Ids: f.IDs, Status: f.Status, StoreID: f.StoreID, CategoryID: f.CategoryID, Search: f.Search, PageLimit: limit + 1}
	if f.Group != "" {
		p.BreakdownGroup = &f.Group
	}
	if p.Ids == nil {
		p.Ids = []uuid.UUID{}
	}
	if f.Month != "" {
		start, err := time.Parse("2006-01", f.Month)
		if err != nil {
			return Page{}, apperr.New(apperr.Invalid, "invalid month").WithField("month", "must be written as YYYY-MM")
		}
		end := start.AddDate(0, 1, 0)
		p.MonthStart = &start
		p.MonthEnd = &end
	}
	scope := receiptScope(userID, f)
	if f.Cursor != "" {
		cursor, err := paging.Decode(f.Cursor, scope)
		if err != nil {
			return Page{}, err
		}
		if cursor.Created.IsZero() {
			return Page{}, paging.CursorError()
		}
		p.HasAfter = true
		p.AfterDate = cursor.Date
		p.AfterCreated = cursor.Created
		p.AfterID = cursor.ID
	}
	rows, err := sqlc.New(s.db).PageReceiptIDs(ctx, p)
	if err != nil {
		return Page{}, err
	}
	q := sqlc.New(s.db)
	return collectPage(rows, limit, scope, func(id uuid.UUID) (Summary, error) {
		return loadSummary(ctx, q, userID, id)
	})
}

// collectPage loads the summaries of one page of rows, which holds up to
// limit rows plus one that only tells whether another page follows. A
// receipt deleted after the page query is skipped, not an error. The next
// cursor is built from the key of the page's last row, loaded or not, so it
// stays correct when the deleted receipts are the last ones of the page.
func collectPage(rows []sqlc.PageReceiptIDsRow, limit int32, scope string, load func(uuid.UUID) (Summary, error)) (Page, error) {
	page := Page{Items: []Summary{}}
	hasMore := len(rows) > int(limit)
	if hasMore {
		rows = rows[:limit]
	}
	for _, row := range rows {
		item, err := load(row.ID)
		if errors.Is(err, pgx.ErrNoRows) {
			continue
		}
		if err != nil {
			return Page{}, classify(err)
		}
		page.Items = append(page.Items, item)
	}
	if hasMore {
		last := rows[len(rows)-1]
		cursor := paging.Cursor{Scope: scope, Date: last.PurchasedOn, Created: last.CreatedAt, ID: last.ID}.Encode()
		page.NextCursor = &cursor
	}
	return page, nil
}

func receiptScope(userID uuid.UUID, f Filter) string {
	ids := slices.Clone(f.IDs)
	slices.SortFunc(ids, func(a, b uuid.UUID) int { return bytes.Compare(a[:], b[:]) })
	return paging.Scope("receipts", userID, struct {
		IDs           []uuid.UUID
		Status, Month string
		Store         uuid.NullUUID
		Category      uuid.NullUUID
		Group, Search string
	}{ids, f.Status, f.Month, f.StoreID, f.CategoryID, f.Group, f.Search})
}

func validStatus(s string) bool {
	switch s {
	case "queued", "processing", "waiting_quota", "needs_review", "ready", "failed":
		return true
	}
	return false
}

func validGroup(s string) bool {
	switch s {
	case "unallocated", "discounts", "uncategorised", "no-store":
		return true
	}
	return false
}
