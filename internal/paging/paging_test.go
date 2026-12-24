package paging

import (
	"encoding/base64"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/go-cmp/cmp"
	"github.com/google/uuid"

	"github.com/enesoglu/receipt-tracker/internal/apperr"
)

// invalidField returns the one field an Invalid error names.
func invalidField(t *testing.T, err error) string {
	t.Helper()
	var classified *apperr.Error
	if !errors.Is(err, apperr.Invalid) || !errors.As(err, &classified) || len(classified.Fields) != 1 {
		t.Fatalf("err = %v, want Invalid with one field", err)
	}
	return classified.Fields[0].Field
}

func TestLimit(t *testing.T) {
	for limit, want := range map[int]int32{0: 50, 1: 1, 100: 100} {
		if got, err := Limit(limit); err != nil || got != want {
			t.Errorf("Limit(%d) = %d, %v, want %d", limit, got, err, want)
		}
	}
	for _, limit := range []int{-1, 101} {
		_, err := Limit(limit)
		if field := invalidField(t, err); field != "limit" {
			t.Errorf("Limit(%d) names field %q", limit, field)
		}
	}
}

func TestDecode_ReturnsWhatWasEncoded(t *testing.T) {
	day := time.Date(2026, 11, 2, 0, 0, 0, 0, time.UTC)
	scope := Scope("receipts", uuid.New(), nil)
	for name, want := range map[string]Cursor{
		"every key": {Version: 1, Scope: scope, ID: uuid.New(), Date: &day, Created: day.Add(time.Hour), Secondary: &day, Name: "Süt"},
		"name only": {Version: 1, Scope: scope, ID: uuid.New(), Name: "Süt"},
	} {
		t.Run(name, func(t *testing.T) {
			got, err := Decode(want.Encode(), scope)
			if err != nil {
				t.Fatal(err)
			}
			if diff := cmp.Diff(want, got); diff != "" {
				t.Errorf("cursor (-want +got):\n%s", diff)
			}
		})
	}
}

func TestDecode_RefusesCursorsOfOtherLists(t *testing.T) {
	user := uuid.New()
	scope := Scope("stores", user, nil)
	raw := func(document string) string { return base64.RawURLEncoding.EncodeToString([]byte(document)) }
	for name, value := range map[string]string{
		"garbage":       "not a cursor",
		"not JSON":      raw("{"),
		"too long":      strings.Repeat("a", 513),
		"other version": raw(`{"v":2,"s":"` + scope + `","i":"` + user.String() + `"}`),
		"other kind":    Cursor{Scope: Scope("categories", user, nil), ID: user}.Encode(),
		"other user":    Cursor{Scope: Scope("stores", uuid.New(), nil), ID: user}.Encode(),
		"other filters": Cursor{Scope: Scope("stores", user, "x"), ID: user}.Encode(),
		"no id":         Cursor{Scope: scope}.Encode(),
		"null byte":     Cursor{Scope: scope, ID: user, Name: "a\x00"}.Encode(),
	} {
		t.Run(name, func(t *testing.T) {
			_, err := Decode(value, scope)
			if field := invalidField(t, err); field != "cursor" {
				t.Errorf("error names field %q, want cursor", field)
			}
		})
	}
}
