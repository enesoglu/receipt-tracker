package receipts

import (
	"encoding/json"
	"errors"
	"os"
	"slices"
	"testing"
	"time"

	"github.com/google/go-cmp/cmp"
	"github.com/google/uuid"
	"github.com/shopspring/decimal"

	"github.com/enesoglu/receipt-tracker/internal/apperr"
	"github.com/enesoglu/receipt-tracker/internal/db/dbtest"
	"github.com/enesoglu/receipt-tracker/internal/db/sqlc"
	"github.com/enesoglu/receipt-tracker/internal/extract"
)

func TestApplyResult_MapsGoldenExtraction(t *testing.T) {
	pool := dbtest.New(t)
	q := sqlc.New(pool)
	now := time.Date(2026, 11, 15, 12, 0, 0, 0, time.UTC)
	user, err := q.CreateAuthUser(t.Context(), sqlc.CreateAuthUserParams{GoogleSub: uuid.NewString(), Email: "synthetic@example.com"})
	if err != nil {
		t.Fatal(err)
	}
	other, err := q.CreateAuthUser(t.Context(), sqlc.CreateAuthUserParams{GoogleSub: uuid.NewString(), Email: "other@example.com"})
	if err != nil {
		t.Fatal(err)
	}
	id := uuid.New()
	if err := q.CreateQueuedReceipt(t.Context(), sqlc.CreateQueuedReceiptParams{ID: id, UserID: user.ID, Title: "Synthetic receipt", Currency: "TRY", Source: "web", Now: now}); err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile("testdata/extraction.json")
	if err != nil {
		t.Fatal(err)
	}
	var result extract.Result
	if err = json.Unmarshal(raw, &result); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if _, err := q.CreateReviewProduct(t.Context(), sqlc.CreateReviewProductParams{UserID: user.ID, CanonicalName: "APPLE JUICE 1 L", Now: now}); err != nil {
			t.Fatal(err)
		}
	}
	// Code owners make this question unambiguous to the test, even without any aliases.
	products, err := pool.Query(t.Context(), "SELECT id FROM products WHERE user_id=$1", user.ID)
	if err != nil {
		t.Fatal(err)
	}
	var ids []uuid.UUID
	for products.Next() {
		var product uuid.UUID
		if err := products.Scan(&product); err != nil {
			t.Fatal(err)
		}
		ids = append(ids, product)
	}
	products.Close()
	if err := products.Err(); err != nil {
		t.Fatal(err)
	}
	storeID, err := q.UpsertExtractedStore(t.Context(), sqlc.UpsertExtractedStoreParams{UserID: user.ID, Name: "Synthetic Market", NormalizedName: "synthetic market", Now: now})
	if err != nil {
		t.Fatal(err)
	}
	for _, product := range ids {
		if err := q.RememberReviewCode(t.Context(), sqlc.RememberReviewCodeParams{UserID: user.ID, ProductID: product, Code: "7654321", Kind: "store", StoreID: uuid.NullUUID{UUID: storeID, Valid: true}, Now: now}); err != nil {
			t.Fatal(err)
		}
	}
	service := New(pool, func() time.Time { return now })
	if err := service.ApplyResult(t.Context(), other.ID, id, result); !errors.Is(err, apperr.NotFound) {
		t.Fatalf("foreign apply=%v", err)
	}
	var previousIDs []uuid.UUID
	for range 2 {
		if err := service.ApplyResult(t.Context(), user.ID, id, result); err != nil {
			t.Fatal(err)
		}
		receipt, err := q.GetReviewReceipt(t.Context(), sqlc.GetReviewReceiptParams{UserID: user.ID, ReceiptID: id})
		if err != nil {
			t.Fatal(err)
		}
		if receipt.Status != "needs_review" {
			t.Fatalf("status=%s", receipt.Status)
		}
		// The identity is stored exactly as extracted, on every pass.
		if receipt.InvoiceNumber == nil || *receipt.InvoiceNumber != "T112026000000000" ||
			!receipt.Ettn.Valid || receipt.Ettn.UUID.String() != "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d" ||
			receipt.SellerTaxNumber == nil || *receipt.SellerTaxNumber != "1234567890" {
			t.Fatalf("identity=%+v %+v %+v", receipt.InvoiceNumber, receipt.Ettn, receipt.SellerTaxNumber)
		}
		lines, err := q.ListReceiptLines(t.Context(), sqlc.ListReceiptLinesParams{UserID: user.ID, ReceiptID: id})
		if err != nil {
			t.Fatal(err)
		}
		ids := make([]uuid.UUID, len(lines))
		for i, l := range lines {
			ids[i] = l.ID
		}
		if previousIDs != nil {
			if diff := cmp.Diff(previousIDs, ids); diff != "" {
				t.Fatalf("reprocess changed line identities: %s", diff)
			}
		}
		previousIDs = ids
		if len(lines) != 5 {
			t.Fatalf("lines=%d", len(lines))
		}
		if lines[0].RawName != "BREAD%01" || lines[0].Name != "BREAD" {
			t.Fatalf("names=%+v", lines[0])
		}
		if lines[4].ProductID.Valid || lines[4].MatchStatus != "unmatched" || lines[4].LineTotal.Decimal.StringFixed(2) != "-5.00" {
			t.Fatalf("discount=%+v", lines[4])
		}
		if lines[1].Quantity.Decimal.String() != "0.5" || lines[1].QuantityUnit == nil || *lines[1].QuantityUnit != "kg" {
			t.Fatalf("weight=%+v", lines[1])
		}
		flags, err := q.GetReceiptFlags(t.Context(), sqlc.GetReceiptFlagsParams{UserID: user.ID, ReceiptID: id})
		if err != nil {
			t.Fatal(err)
		}
		var kinds []string
		for _, f := range flags {
			kinds = append(kinds, f.Kind)
			if f.Kind == "uncertain_match" {
				var detail struct{ Reason string }
				if err := json.Unmarshal(f.Detail, &detail); err != nil {
					t.Fatal(err)
				}
				if detail.Reason != "ambiguous_code" {
					t.Fatalf("reason=%s", detail.Reason)
				}
			}
		}
		slices.Sort(kinds)
		if diff := cmp.Diff([]string{"line_math", "low_confidence", "uncertain_match"}, kinds); diff != "" {
			t.Fatal(diff)
		}
	}
	var count int
	if err := pool.QueryRow(t.Context(), "SELECT count(*) FROM products WHERE user_id=$1", user.ID).Scan(&count); err != nil {
		t.Fatal(err)
	}
	if count != 5 {
		t.Fatalf("products=%d; reprocess created duplicates", count)
	}
	var kind string
	if err := pool.QueryRow(t.Context(), "SELECT kind FROM product_codes WHERE user_id=$1 AND code='1234567'", user.ID).Scan(&kind); err != nil {
		t.Fatal(err)
	}
	if kind != "store" {
		t.Fatalf("short code kind=%s", kind)
	}
}

func TestApplyResult_DuplicateNeedsSameCurrency(t *testing.T) {
	pool := dbtest.New(t)
	q := sqlc.New(pool)
	now := time.Date(2026, 11, 19, 12, 0, 0, 0, time.UTC)
	user := resolutionUser(t, q, "duplicate-currency@example.com")
	service := New(pool, func() time.Time { return now })
	// seed applies one receipt to the one store, on one date, with one
	// 50.00 total in the given currency.
	seed := func(currency string) uuid.UUID {
		t.Helper()
		amount := extract.Field[decimal.Decimal]{Value: decimal.New(50, 0), Confidence: .9, Found: true}
		result := storeResult("Synthetic Market", "", .9)
		result.Date = extract.Field[time.Time]{Value: now.Truncate(24 * time.Hour), Confidence: .9, Found: true}
		result.Total = amount
		result.Currency = extract.Field[string]{Value: currency, Confidence: .9, Found: true}
		result.Lines = []extract.Line{{Name: extract.Field[string]{Value: "BREAD", Confidence: .9, Found: true}, Total: amount, Confidence: .9}}
		id := queuedReceipt(t, q, user, now)
		if err := service.ApplyResult(t.Context(), user, id, result); err != nil {
			t.Fatal(err)
		}
		return id
	}
	eur := seed("EUR")
	// The same store, date and total in another currency is no duplicate.
	foreign := seed("TRY")
	if got := flagsOfKind(t, q, user, foreign, "possible_duplicate"); len(got) != 0 {
		t.Fatalf("possible_duplicate flags = %+v, want none across currencies", got)
	}
	// The same amounts in one currency still flag, naming the first.
	same := seed("EUR")
	flags := flagsOfKind(t, q, user, same, "possible_duplicate")
	if len(flags) != 1 {
		t.Fatalf("possible_duplicate flags = %+v, want one", flags)
	}
	var detail struct{ OtherReceiptID uuid.UUID }
	if err := json.Unmarshal(flags[0].Detail, &detail); err != nil {
		t.Fatal(err)
	}
	if detail.OtherReceiptID != eur {
		t.Errorf("other receipt = %v, want %v", detail.OtherReceiptID, eur)
	}
}

func TestApplyResult_UnreadableLinesNeverShareAProduct(t *testing.T) {
	pool := dbtest.New(t)
	q := sqlc.New(pool)
	now := time.Date(2026, 11, 19, 12, 0, 0, 0, time.UTC)
	user := resolutionUser(t, q, "unreadable@example.com")
	service := New(pool, func() time.Time { return now })
	line := func(code string) extract.Line {
		l := extract.Line{Total: extract.Field[decimal.Decimal]{Value: decimal.New(10, 0), Confidence: .9, Found: true}, Confidence: .9}
		if code != "" {
			l.ProductCode = extract.Field[string]{Value: code, Confidence: .9, Found: true}
		}
		return l
	}
	result := storeResult("Synthetic Market", "", .9)
	result.Lines = []extract.Line{line(""), line(""), line("1111111"), line("2222222"), line("1111111")}
	id := queuedReceipt(t, q, user, now)
	if err := service.ApplyResult(t.Context(), user, id, result); err != nil {
		t.Fatal(err)
	}

	d, err := service.Get(t.Context(), user, id)
	if err != nil {
		t.Fatal(err)
	}
	for _, l := range d.Lines[:2] {
		if l.Item.Name != unreadableItem || l.Item.MatchStatus != "unmatched" || l.Product != nil {
			t.Errorf("line without a code = %q %s %+v, want the unmatched placeholder", l.Item.Name, l.Item.MatchStatus, l.Product)
		}
	}
	first, second, repeat := d.Lines[2].Product, d.Lines[3].Product, d.Lines[4].Product
	if first == nil || second == nil || repeat == nil {
		t.Fatalf("lines with a code were not linked: %+v %+v %+v", first, second, repeat)
	}
	if first.ID == second.ID {
		t.Error("two codes share one product through the placeholder name")
	}
	if first.ID != repeat.ID {
		t.Error("the same code did not find its product again")
	}
	if n := countRows(t, pool, "SELECT count(*) FROM product_aliases WHERE user_id=$1", user); n != 0 {
		t.Errorf("aliases = %d, want none: the placeholder is not a name", n)
	}
}

func TestApplyResult_SizeTheColumnCannotHoldIsLeftOut(t *testing.T) {
	pool := dbtest.New(t)
	q := sqlc.New(pool)
	now := time.Date(2026, 11, 19, 12, 0, 0, 0, time.UTC)
	user := resolutionUser(t, q, "tiny-size@example.com")
	service := New(pool, func() time.Time { return now })
	result := storeResult("Synthetic Market", "", .9)
	for _, name := range []string{"SAFFRON 0,0004 KG", "PEPPER 0,005 KG"} {
		result.Lines = append(result.Lines, extract.Line{Name: extract.Field[string]{Value: name, Confidence: .9, Found: true}, Confidence: .9})
	}
	id := queuedReceipt(t, q, user, now)
	if err := service.ApplyResult(t.Context(), user, id, result); err != nil {
		t.Fatalf("one tiny size failed the whole receipt: %v", err)
	}
	d, err := service.Get(t.Context(), user, id)
	if err != nil {
		t.Fatal(err)
	}
	tiny, small := d.Lines[0].Product, d.Lines[1].Product
	if tiny == nil || tiny.SizeValue.Valid || tiny.SizeUnit != nil {
		t.Errorf("product = %+v, want one without a size", tiny)
	}
	if small == nil || !small.SizeValue.Valid || small.SizeValue.Decimal.String() != "0.005" {
		t.Errorf("product = %+v, want the size 0.005", small)
	}
}
