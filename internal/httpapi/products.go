package httpapi

import (
	"context"

	"github.com/google/uuid"
	openapi_types "github.com/oapi-codegen/runtime/types"

	"github.com/enesoglu/receipt-tracker/internal/apperr"
	"github.com/enesoglu/receipt-tracker/internal/products"
)

// productsHandlers serves the operations of the products tag: the product catalogue and price history.
// It holds what those operations need and nothing else, so each tag is
// built and changed in its own file.
type productsHandlers struct {
	products *products.Service
	amounts  amountParser
}

func (h productsHandlers) identity(ctx context.Context) (uuid.UUID, error) {
	if h.products == nil {
		return uuid.Nil, serviceUnavailable()
	}
	id, ok := UserID(ctx)
	if !ok {
		return uuid.Nil, unauthenticated()
	}
	return id, nil
}

// ListProducts returns one page of products that match the search.
func (h productsHandlers) ListProducts(ctx context.Context, request ListProductsRequestObject) (ListProductsResponseObject, error) {
	userID, err := h.identity(ctx)
	if err != nil {
		return nil, err
	}
	p := request.Params
	f := products.Filter{}
	if p.Q != nil {
		if *p.Q == "" {
			return nil, apperr.New(apperr.Invalid, "search must not be empty").WithField("q", "must not be empty")
		}
		f.Search = *p.Q
	}
	if p.CategoryId != nil {
		f.CategoryID = uuid.NullUUID{UUID: *p.CategoryId, Valid: true}
	}
	if p.Limit != nil {
		if *p.Limit == 0 {
			return nil, apperr.New(apperr.Invalid, "limit must be between 1 and 100").WithField("limit", "must be between 1 and 100")
		}
		f.Limit = *p.Limit
	}
	if p.Cursor != nil {
		if *p.Cursor == "" {
			return nil, apperr.New(apperr.Invalid, "cursor must not be empty").WithField("cursor", "must not be empty")
		}
		f.Cursor = *p.Cursor
	}
	page, err := h.products.List(ctx, userID, f)
	if err != nil {
		return nil, err
	}
	response := ListProducts200JSONResponse{Items: make([]ProductSummary, 0, len(page.Items)), NextCursor: page.NextCursor}
	for _, item := range page.Items {
		response.Items = append(response.Items, productSummaryResponse(item))
	}
	return response, nil
}

// GetProduct returns a product with its names and codes.
func (h productsHandlers) GetProduct(ctx context.Context, request GetProductRequestObject) (GetProductResponseObject, error) {
	userID, err := h.identity(ctx)
	if err != nil {
		return nil, err
	}
	d, err := h.products.Get(ctx, userID, request.ProductId)
	if err != nil {
		return nil, err
	}
	return GetProduct200JSONResponse(productResponse(d)), nil
}

// UpdateProduct replaces the name, category and size of a product.
func (h productsHandlers) UpdateProduct(ctx context.Context, request UpdateProductRequestObject) (UpdateProductResponseObject, error) {
	userID, err := h.identity(ctx)
	if err != nil {
		return nil, err
	}
	if request.Body == nil {
		return nil, apperr.New(apperr.Invalid, "product body is required")
	}
	body := *request.Body
	size, err := h.amounts.parse(body.SizeValue, 3, "sizeValue", false)
	if err != nil {
		return nil, err
	}
	u := products.Update{CanonicalName: body.CanonicalName, SizeValue: size, SizeUnit: body.SizeUnit}
	if body.PriceBasis != nil {
		u.PriceBasis = string(*body.PriceBasis)
	}
	if body.CategoryId != nil {
		u.CategoryID = uuid.NullUUID{UUID: *body.CategoryId, Valid: true}
	}
	d, err := h.products.Update(ctx, userID, request.ProductId, u)
	if err != nil {
		return nil, err
	}
	return UpdateProduct200JSONResponse(productResponse(d)), nil
}

// MergeProducts merges another product into the one in the path.
func (h productsHandlers) MergeProducts(ctx context.Context, request MergeProductsRequestObject) (MergeProductsResponseObject, error) {
	userID, err := h.identity(ctx)
	if err != nil {
		return nil, err
	}
	if request.Body == nil {
		return nil, apperr.New(apperr.Invalid, "merge body is required")
	}
	merged, err := h.products.Merge(ctx, userID, request.ProductId, request.Body.SourceProductId)
	if err != nil {
		return nil, err
	}
	p := productResponse(merged.Detail)
	response := MergeProducts200JSONResponse{
		Id: p.Id, CanonicalName: p.CanonicalName, Category: p.Category, SizeValue: p.SizeValue, SizeUnit: p.SizeUnit,
		PriceBasis: p.PriceBasis, PurchaseCount: p.PurchaseCount, LastPurchase: p.LastPurchase,
		Aliases: p.Aliases, Codes: p.Codes, CreatedAt: p.CreatedAt, UpdatedAt: p.UpdatedAt,
	}
	if m := merged.MixedSizes; m != nil {
		response.MixedSizes = &MixedSizes{Basis: PriceBasis(m.Basis), Sizes: m.Sizes}
	}
	return response, nil
}

// SplitProduct moves chosen names of a product to a new product.
func (h productsHandlers) SplitProduct(ctx context.Context, request SplitProductRequestObject) (SplitProductResponseObject, error) {
	userID, err := h.identity(ctx)
	if err != nil {
		return nil, err
	}
	if request.Body == nil {
		return nil, apperr.New(apperr.Invalid, "split body is required")
	}
	d, err := h.products.Split(ctx, userID, request.ProductId, request.Body.AliasIds, request.Body.CanonicalName)
	if err != nil {
		return nil, err
	}
	return SplitProduct201JSONResponse(productResponse(d)), nil
}

// DeleteProductAlias removes one name from a product.
func (h productsHandlers) DeleteProductAlias(ctx context.Context, request DeleteProductAliasRequestObject) (DeleteProductAliasResponseObject, error) {
	userID, err := h.identity(ctx)
	if err != nil {
		return nil, err
	}
	d, err := h.products.RemoveAlias(ctx, userID, request.ProductId, request.AliasId)
	if err != nil {
		return nil, err
	}
	return DeleteProductAlias200JSONResponse(productResponse(d)), nil
}

// GetProductPriceHistory returns the purchases of a product and a summary per store.
func (h productsHandlers) GetProductPriceHistory(ctx context.Context, request GetProductPriceHistoryRequestObject) (GetProductPriceHistoryResponseObject, error) {
	userID, err := h.identity(ctx)
	if err != nil {
		return nil, err
	}
	p := request.Params
	f := products.HistoryFilter{}
	if p.From != nil {
		f.From = &p.From.Time
	}
	if p.To != nil {
		f.To = &p.To.Time
	}
	if p.StoreId != nil {
		f.StoreID = uuid.NullUUID{UUID: *p.StoreId, Valid: true}
	}
	history, err := h.products.PriceHistory(ctx, userID, request.ProductId, f)
	if err != nil {
		return nil, err
	}
	response := GetProductPriceHistory200JSONResponse{
		ProductId: history.ProductID,
		Points:    make([]PricePoint, 0, len(history.Points)),
		Stores:    make([]StorePriceSummary, 0, len(history.Stores)),
	}
	for _, point := range history.Points {
		response.Points = append(response.Points, PricePoint{
			ReceiptId: point.ReceiptID, LineItemId: point.LineItemID,
			PurchasedOn: openapi_types.Date{Time: point.PurchasedOn}, Store: refResponse(point.Store),
			UnitPrice: point.UnitPrice.StringFixed(2), Quantity: quantityResponse(point.Quantity),
			QuantityUnit: point.QuantityUnit, Currency: point.Currency,
			Basis: PriceBasis(point.Basis), BasisPrice: moneyResponse(point.BasisPrice),
		})
	}
	for _, summary := range history.Stores {
		response.Stores = append(response.Stores, StorePriceSummary{
			Store: refResponse(summary.Store), Currency: summary.Currency,
			Min: summary.Min.StringFixed(2), Max: summary.Max.StringFixed(2), Latest: summary.Latest.StringFixed(2),
			LatestOn: openapi_types.Date{Time: summary.LatestOn}, PurchaseCount: summary.PurchaseCount,
		})
	}
	return response, nil
}

func refResponse(r *products.Ref) *StoreRef {
	if r == nil {
		return nil
	}
	return &StoreRef{Id: r.ID, Name: r.Name}
}

func productSummaryResponse(s products.Summary) ProductSummary {
	p := s.Product
	response := ProductSummary{
		Id: p.ID, CanonicalName: p.CanonicalName, SizeValue: quantityResponse(p.SizeValue), SizeUnit: p.SizeUnit,
		PurchaseCount: s.PurchaseCount, PriceBasis: PriceBasis(p.PriceBasis),
	}
	if s.Category != nil {
		response.Category = &CategoryRef{Id: s.Category.ID, Name: s.Category.Name}
	}
	if last := s.LastPurchase; last != nil {
		response.LastPurchase = &LastPurchase{
			PurchasedOn: openapi_types.Date{Time: last.PurchasedOn}, UnitPrice: last.UnitPrice.StringFixed(2),
			Currency: last.Currency, Store: refResponse(last.Store),
		}
	}
	return response
}

func productResponse(d products.Detail) Product {
	summary := productSummaryResponse(d.Summary)
	response := Product{
		Id: summary.Id, CanonicalName: summary.CanonicalName, Category: summary.Category,
		SizeValue: summary.SizeValue, SizeUnit: summary.SizeUnit, PurchaseCount: summary.PurchaseCount, PriceBasis: summary.PriceBasis,
		LastPurchase: summary.LastPurchase, CreatedAt: d.Product.CreatedAt.UTC(), UpdatedAt: d.Product.UpdatedAt.UTC(),
		Aliases: make([]ProductAlias, 0, len(d.Aliases)), Codes: make([]ProductCode, 0, len(d.Codes)),
	}
	for _, a := range d.Aliases {
		response.Aliases = append(response.Aliases, ProductAlias{
			Id: a.ID, RawName: a.RawName, NormalizedName: a.NormalizedName, Store: refResponse(a.Store),
			SeenCount: int(a.SeenCount), LastSeenAt: a.LastSeenAt.UTC(),
		})
	}
	for _, c := range d.Codes {
		response.Codes = append(response.Codes, ProductCode{
			Id: c.ID, Code: c.Code, Kind: ProductCodeKind(c.Kind), Store: refResponse(c.Store), SeenCount: int(c.SeenCount),
		})
	}
	return response
}
