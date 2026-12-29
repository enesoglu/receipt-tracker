package extract_test

import (
	"testing"
	"time"

	"github.com/enesoglu/receipt-tracker/internal/db/dbtest"
	"github.com/enesoglu/receipt-tracker/internal/extract"
)

func TestUsage_ExhaustedAtMonthRolloverWaitsForNextMonth(t *testing.T) {
	pool := dbtest.New(t)
	beforeMidnight := time.Date(2026, 11, 30, 23, 59, 59, 0, time.UTC)
	afterMidnight := time.Date(2026, 12, 1, 0, 0, 1, 0, time.UTC)

	seed := extract.NewUsage(pool, extract.ProviderAzure, 1, func() time.Time { return beforeMidnight })
	if err := seed.Count(t.Context(), 1); err != nil {
		t.Fatalf("count: %v", err)
	}

	calls := 0
	usage := extract.NewUsage(pool, extract.ProviderAzure, 1, func() time.Time {
		calls++
		if calls == 1 {
			return beforeMidnight
		}
		return afterMidnight
	})

	exhausted, next, err := usage.Exhausted(t.Context())
	if err != nil {
		t.Fatalf("exhausted: %v", err)
	}
	if !exhausted {
		t.Fatal("exhausted = false, want true")
	}
	want := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	if !next.Equal(want) {
		t.Errorf("next = %v, want %v", next, want)
	}
}
