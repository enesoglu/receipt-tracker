package products_test

import (
	"encoding/json"
	"errors"
	"testing"

	"github.com/google/go-cmp/cmp"
	"github.com/google/uuid"

	"github.com/enesoglu/receipt-tracker/internal/apperr"
)

func TestRemoveAlias_ForgetsOneNameAndKeepsPurchases(t *testing.T) {
	f := newMergeFixture(t)
	misread := f.alias(f.alice, f.target, "AYRAN I LT", uuid.Nil, 1)
	want := f.snapshot(f.alice)
	want.Aliases = nil
	for _, a := range f.snapshot(f.alice).Aliases {
		if a != "Ayran 1 L | AYRAN I LT | ayran i lt | - | 1" {
			want.Aliases = append(want.Aliases, a)
		}
	}

	d, err := f.service.RemoveAlias(t.Context(), f.alice, f.target, misread)
	if err != nil {
		t.Fatal(err)
	}
	if diff := cmp.Diff(want, f.snapshot(f.alice)); diff != "" {
		t.Errorf("catalogue (-want +got):\n%s", diff)
	}
	if len(d.Aliases) != 2 || !d.Product.UpdatedAt.Equal(testNow()) {
		t.Errorf("returned detail = %+v", d)
	}
	var raw []byte
	if err := f.pool.QueryRow(t.Context(), `SELECT detail FROM audit_events WHERE user_id = $1 AND entity = 'product' AND entity_id = $2 AND action = 'alias_removed'`, f.alice, f.target).Scan(&raw); err != nil {
		t.Fatal(err)
	}
	var detail struct {
		Alias struct {
			ID      uuid.UUID `json:"id"`
			RawName string    `json:"rawName"`
		} `json:"alias"`
	}
	if err := json.Unmarshal(raw, &detail); err != nil {
		t.Fatal(err)
	}
	if detail.Alias.ID != misread || detail.Alias.RawName != "AYRAN I LT" {
		t.Errorf("audit detail = %s", raw)
	}
}

func TestRemoveAlias_AllowsTheLastName(t *testing.T) {
	f := newFixture(t)
	product := f.product(f.alice, "Boza")
	only := f.alias(f.alice, product, "B0ZA", uuid.Nil, 1)
	d, err := f.service.RemoveAlias(t.Context(), f.alice, product, only)
	if err != nil || len(d.Aliases) != 0 {
		t.Fatalf("aliases = %+v, err = %v", d.Aliases, err)
	}
}

func TestRemoveAlias_RefusesNamesThatAreNotTheProducts(t *testing.T) {
	f := newMergeFixture(t)
	mine := f.alias(f.alice, f.target, "MINE", uuid.Nil, 1)
	elsewhere := f.alias(f.alice, f.other, "ELSEWHERE", uuid.Nil, 1)
	before := f.snapshot(f.alice)
	for name, tc := range map[string]struct{ user, product, alias uuid.UUID }{
		"another user":    {f.bob, f.target, mine},
		"another product": {f.alice, f.target, elsewhere},
		"missing alias":   {f.alice, f.target, uuid.New()},
		"missing product": {f.alice, uuid.New(), mine},
	} {
		t.Run(name, func(t *testing.T) {
			if _, err := f.service.RemoveAlias(t.Context(), tc.user, tc.product, tc.alias); !errors.Is(err, apperr.NotFound) {
				t.Errorf("err = %v, want not found", err)
			}
		})
	}
	if diff := cmp.Diff(before, f.snapshot(f.alice)); diff != "" {
		t.Errorf("catalogue changed (-want +got):\n%s", diff)
	}
}
