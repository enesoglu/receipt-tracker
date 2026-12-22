import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useLogout, useMe } from './auth';
import {
  useCategories,
  useCreateCategory,
  useDeleteCategory,
  useUpdateCategory,
} from './categories';
import { api } from './client';
import {
  useMergeProducts,
  useProduct,
  useProductPriceHistory,
  useProducts,
  useDeleteProductAlias,
  useSplitProduct,
  useUpdateProduct,
} from './products';
import { queryKeys } from './query-keys';
import { createAppQueryClient } from './query-client';
import { QueryProvider } from './QueryProvider';
import {
  receiptImageUrl,
  useCreateLineItem,
  useDeleteLineItem,
  useDeleteReceipt,
  useReceipt,
  useReceipts,
  useReprocessReceipt,
  useUpdateLineItem,
  useUpdateReceipt,
} from './receipts';
import { useMonthBreakdown, useMonthlySpending } from './reports';
import { usePipeline } from './pipeline';
import { useResolveReviewFlag, useReviewFlags } from './review';
import {
  useAcceptReceiptSuggestion,
  useIgnoreReceiptSuggestion,
  useReceiptSuggestions,
  useSuggestionsStatus,
} from './suggestions';
import { useSettings, useUpdateSettings, useUsage } from './settings';
import { useDisconnectStorage, useStorageStatus } from './storage';
import { useStores, useUpdateStore } from './stores';

function okResult<Data>(data: Data) {
  return Promise.resolve({
    data,
    response: new Response(null, { status: 200 }),
  }) as ReturnType<typeof api.GET>;
}

function createWrapper() {
  const client = createAppQueryClient({ staleTime: 0 });
  function Wrapper({ children }: { children: ReactNode }) {
    return <QueryProvider client={client}>{children}</QueryProvider>;
  }
  return { client, Wrapper };
}

describe('API query and mutation hooks', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('calls auth hooks and clears cached user + queries on logout', async () => {
    const getSpy = vi.spyOn(api, 'GET').mockResolvedValue(
      okResult({
        id: 'u1',
        email: 'ada@example.com',
        name: 'Ada Example',
        isAdmin: true,
      }) as never,
    );
    const postSpy = vi
      .spyOn(api, 'POST')
      .mockResolvedValue(okResult(undefined) as never);

    const { client, Wrapper } = createWrapper();
    client.setQueryData(queryKeys.receipts.list(), {
      items: [],
      nextCursor: null,
    });

    const meHook = renderHook(() => useMe(), { wrapper: Wrapper });
    await waitFor(() => expect(meHook.result.current.data?.id).toBe('u1'));
    expect(getSpy).toHaveBeenCalledWith('/me');

    const logoutHook = renderHook(() => useLogout(), { wrapper: Wrapper });
    await act(async () => {
      await logoutHook.result.current.mutateAsync();
    });

    expect(postSpy).toHaveBeenCalledWith('/auth/logout');
    expect(client.getQueryData(queryKeys.me)).toBeNull();
    expect(client.getQueryData(queryKeys.receipts.list())).toBeUndefined();
  });

  it('fetches pipeline stages for given ids and for all unsettled receipts', async () => {
    const getSpy = vi.spyOn(api, 'GET').mockResolvedValue(
      okResult({
        items: [
          {
            receiptId: '0193a1b2-0000-7000-8000-000000000001',
            stage: 'queued',
            queuePosition: 2,
            failureReason: null,
          },
        ],
      }) as never,
    );

    const { Wrapper } = createWrapper();

    const idsHook = renderHook(
      () => usePipeline({ ids: ['0193a1b2-0000-7000-8000-000000000001'] }),
      { wrapper: Wrapper },
    );
    await waitFor(() => expect(idsHook.result.current.isSuccess).toBe(true));
    expect(getSpy).toHaveBeenCalledWith('/pipeline', {
      params: {
        query: { ids: ['0193a1b2-0000-7000-8000-000000000001'] },
      },
    });
    expect(idsHook.result.current.data?.items[0]).toEqual({
      receiptId: '0193a1b2-0000-7000-8000-000000000001',
      stage: 'queued',
      queuePosition: 2,
      failureReason: null,
    });

    const allHook = renderHook(() => usePipeline(), { wrapper: Wrapper });
    await waitFor(() => expect(allHook.result.current.isSuccess).toBe(true));
    expect(getSpy).toHaveBeenCalledWith('/pipeline', {
      params: { query: {} },
    });
  });

  it('covers receipt, line item, and image URL hooks', async () => {
    expect(receiptImageUrl('rec-1', 'img-1')).toBe(
      '/api/v1/receipts/rec-1/images/img-1',
    );
    expect(receiptImageUrl('rec-1', 'img-1', 'original')).toBe(
      '/api/v1/receipts/rec-1/images/img-1?variant=original',
    );

    const sampleReceipt = { id: 'rec-1' };
    const getSpy = vi.spyOn(api, 'GET').mockImplementation((path) => {
      if (path === '/receipts') {
        return okResult({ items: [], nextCursor: null }) as never;
      }
      return okResult(sampleReceipt) as never;
    });
    const putSpy = vi
      .spyOn(api, 'PUT')
      .mockResolvedValue(okResult(sampleReceipt) as never);
    const postSpy = vi
      .spyOn(api, 'POST')
      .mockResolvedValue(okResult(sampleReceipt) as never);
    const deleteSpy = vi
      .spyOn(api, 'DELETE')
      .mockResolvedValue(okResult(sampleReceipt) as never);

    const { client, Wrapper } = createWrapper();

    const listHook = renderHook(
      () => useReceipts({ status: 'needs_review' }, { enabled: true }),
      {
        wrapper: Wrapper,
      },
    );
    await waitFor(() => expect(listHook.result.current.isSuccess).toBe(true));

    const disabledListHook = renderHook(
      () => useReceipts({ ids: ['rec-disabled'] }, { enabled: false }),
      { wrapper: Wrapper },
    );
    expect(disabledListHook.result.current.fetchStatus).toBe('idle');

    const detailHook = renderHook(() => useReceipt('rec-1'), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(detailHook.result.current.isSuccess).toBe(true));
    expect(getSpy).toHaveBeenCalledWith('/receipts/{receiptId}', {
      params: { path: { receiptId: 'rec-1' } },
    });

    const updateHook = renderHook(() => useUpdateReceipt('rec-1'), {
      wrapper: Wrapper,
    });
    const reprocessHook = renderHook(() => useReprocessReceipt('rec-1'), {
      wrapper: Wrapper,
    });
    const createLineHook = renderHook(() => useCreateLineItem('rec-1'), {
      wrapper: Wrapper,
    });
    const updateLineHook = renderHook(() => useUpdateLineItem('rec-1'), {
      wrapper: Wrapper,
    });
    const deleteLineHook = renderHook(() => useDeleteLineItem('rec-1'), {
      wrapper: Wrapper,
    });
    const deleteReceiptHook = renderHook(() => useDeleteReceipt(), {
      wrapper: Wrapper,
    });

    await act(async () => {
      await updateHook.result.current.mutateAsync({
        title: 'Market',
        currency: 'TRY',
      });
      await reprocessHook.result.current.mutateAsync();
      await createLineHook.result.current.mutateAsync({
        name: 'MILK',
        quantity: '1',
        quantityUnit: 'each',
        lineTotal: '42.00',
      });
      await updateLineHook.result.current.mutateAsync({
        lineItemId: 'li-1',
        body: {
          name: 'MILK 1L',
          quantity: '1',
          quantityUnit: 'each',
          lineTotal: '42.00',
        },
      });
      await deleteLineHook.result.current.mutateAsync('li-1');
      await deleteReceiptHook.result.current.mutateAsync('rec-1');
    });

    expect(putSpy).toHaveBeenCalledTimes(2);
    expect(postSpy).toHaveBeenCalledTimes(2);
    expect(deleteSpy).toHaveBeenCalledTimes(2);
    expect(
      client.getQueryData(queryKeys.receipts.detail('rec-1')),
    ).toBeUndefined();
  });

  it('covers review, product, store, category, report, settings, and storage hooks', async () => {
    vi.spyOn(api, 'GET').mockResolvedValue(okResult({}) as never);
    vi.spyOn(api, 'POST').mockResolvedValue(okResult({ id: 'res-1' }) as never);
    vi.spyOn(api, 'PUT').mockResolvedValue(okResult({}) as never);
    vi.spyOn(api, 'DELETE').mockResolvedValue(okResult(undefined) as never);

    const { Wrapper } = createWrapper();

    const hooks = {
      reviewList: renderHook(() => useReviewFlags({ limit: 5 }), {
        wrapper: Wrapper,
      }),
      resolveReview: renderHook(() => useResolveReviewFlag(), {
        wrapper: Wrapper,
      }),
      productsList: renderHook(() => useProducts({ q: 'ayran' }), {
        wrapper: Wrapper,
      }),
      productDetail: renderHook(() => useProduct('prod-1'), {
        wrapper: Wrapper,
      }),
      productUpdate: renderHook(() => useUpdateProduct('prod-1'), {
        wrapper: Wrapper,
      }),
      productMerge: renderHook(() => useMergeProducts('prod-1'), {
        wrapper: Wrapper,
      }),
      productSplit: renderHook(() => useSplitProduct('prod-1'), {
        wrapper: Wrapper,
      }),
      productAliasDelete: renderHook(() => useDeleteProductAlias('prod-1'), {
        wrapper: Wrapper,
      }),
      priceHistory: renderHook(
        () => useProductPriceHistory('prod-1', { from: '2026-01-01' }),
        { wrapper: Wrapper },
      ),
      storesList: renderHook(() => useStores(), { wrapper: Wrapper }),
      storeUpdate: renderHook(() => useUpdateStore(), { wrapper: Wrapper }),
      categoriesList: renderHook(() => useCategories(), { wrapper: Wrapper }),
      categoryCreate: renderHook(() => useCreateCategory(), {
        wrapper: Wrapper,
      }),
      categoryUpdate: renderHook(() => useUpdateCategory(), {
        wrapper: Wrapper,
      }),
      categoryDelete: renderHook(() => useDeleteCategory(), {
        wrapper: Wrapper,
      }),
      monthlySpending: renderHook(
        () => useMonthlySpending({ from: '2026-01', to: '2026-11' }),
        { wrapper: Wrapper },
      ),
      monthBreakdown: renderHook(
        () => useMonthBreakdown({ month: '2026-11', groupBy: 'category' }),
        { wrapper: Wrapper },
      ),
      settings: renderHook(() => useSettings(), { wrapper: Wrapper }),
      settingsUpdate: renderHook(() => useUpdateSettings(), {
        wrapper: Wrapper,
      }),
      usage: renderHook(() => useUsage(), { wrapper: Wrapper }),
      storageStatus: renderHook(() => useStorageStatus(), { wrapper: Wrapper }),
      storageDisconnect: renderHook(() => useDisconnectStorage(), {
        wrapper: Wrapper,
      }),
    };

    await waitFor(() => {
      expect(hooks.reviewList.result.current.isSuccess).toBe(true);
      expect(hooks.productsList.result.current.isSuccess).toBe(true);
      expect(hooks.productDetail.result.current.isSuccess).toBe(true);
      expect(hooks.priceHistory.result.current.isSuccess).toBe(true);
      expect(hooks.storesList.result.current.isSuccess).toBe(true);
      expect(hooks.categoriesList.result.current.isSuccess).toBe(true);
      expect(hooks.monthlySpending.result.current.isSuccess).toBe(true);
      expect(hooks.monthBreakdown.result.current.isSuccess).toBe(true);
      expect(hooks.settings.result.current.isSuccess).toBe(true);
      expect(hooks.usage.result.current.isSuccess).toBe(true);
      expect(hooks.storageStatus.result.current.isSuccess).toBe(true);
    });

    await act(async () => {
      await hooks.resolveReview.result.current.mutateAsync({
        flagId: 'flag-1',
        body: { action: 'accept' },
      });
      await hooks.productUpdate.result.current.mutateAsync({
        canonicalName: 'Ayran 1 L',
      });
      await hooks.productMerge.result.current.mutateAsync({
        sourceProductId: 'prod-2',
      });
      await hooks.productSplit.result.current.mutateAsync({
        aliasIds: ['alias-1'],
        canonicalName: 'Ayran 500 ml',
      });
      await hooks.productAliasDelete.result.current.mutateAsync('alias-1');
      await hooks.storeUpdate.result.current.mutateAsync({
        storeId: 'store-1',
        body: { name: 'Corner Market' },
      });
      await hooks.categoryCreate.result.current.mutateAsync({ name: 'Dairy' });
      await hooks.categoryUpdate.result.current.mutateAsync({
        categoryId: 'cat-1',
        body: { name: 'Dairy & Eggs' },
      });
      await hooks.categoryDelete.result.current.mutateAsync('cat-1');
      await hooks.settingsUpdate.result.current.mutateAsync({
        defaultCurrency: 'TRY',
        defaultReceiptTitle: 'Home shopping',
        llmSuggestionsEnabled: true,
      });
      await hooks.storageDisconnect.result.current.mutateAsync();
    });
  });

  it('covers suggestion hooks with exact request targets and cache updates', async () => {
    const getSpy = vi.spyOn(api, 'GET').mockImplementation((path) => {
      if (path === '/suggestions/status') {
        return okResult({ available: true, offline: false }) as never;
      }
      return okResult({ items: [] }) as never;
    });
    const postSpy = vi.spyOn(api, 'POST').mockImplementation((path) => {
      if (path === '/receipts/{receiptId}/suggestions/{suggestionId}/accept') {
        return okResult({ id: 'rec-1', lineItems: [] }) as never;
      }
      return okResult({
        id: 'sug-2',
        receiptId: 'rec-1',
        status: 'ignored',
      }) as never;
    });

    const { client, Wrapper } = createWrapper();
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries');

    const listHook = renderHook(() => useReceiptSuggestions('rec-1'), {
      wrapper: Wrapper,
    });
    const statusHook = renderHook(() => useSuggestionsStatus(true), {
      wrapper: Wrapper,
    });
    const disabledStatusHook = renderHook(() => useSuggestionsStatus(false), {
      wrapper: Wrapper,
    });

    await waitFor(() => expect(listHook.result.current.isSuccess).toBe(true));
    expect(getSpy).toHaveBeenCalledWith('/receipts/{receiptId}/suggestions', {
      params: { path: { receiptId: 'rec-1' } },
    });

    await waitFor(() => expect(statusHook.result.current.isSuccess).toBe(true));
    expect(getSpy).toHaveBeenCalledWith('/suggestions/status');
    expect(disabledStatusHook.result.current.fetchStatus).toBe('idle');

    // Seed the receipt's suggestion list, then detach the query so cache
    // updates from the mutations below are observable without a refetch.
    listHook.unmount();
    client.setQueryData(queryKeys.suggestions.forReceipt('rec-1'), {
      items: [{ id: 'sug-2', receiptId: 'rec-1', status: 'pending' }],
    });

    const acceptHook = renderHook(() => useAcceptReceiptSuggestion(), {
      wrapper: Wrapper,
    });
    const ignoreHook = renderHook(() => useIgnoreReceiptSuggestion(), {
      wrapper: Wrapper,
    });

    await act(async () => {
      await acceptHook.result.current.mutateAsync({
        receiptId: 'rec-1',
        suggestionId: 'sug-1',
      });
      await ignoreHook.result.current.mutateAsync({
        receiptId: 'rec-1',
        suggestionId: 'sug-2',
      });
    });

    expect(postSpy).toHaveBeenCalledWith(
      '/receipts/{receiptId}/suggestions/{suggestionId}/accept',
      { params: { path: { receiptId: 'rec-1', suggestionId: 'sug-1' } } },
    );
    expect(postSpy).toHaveBeenCalledWith(
      '/receipts/{receiptId}/suggestions/{suggestionId}/ignore',
      { params: { path: { receiptId: 'rec-1', suggestionId: 'sug-2' } } },
    );
    expect(client.getQueryData(queryKeys.receipts.detail('rec-1'))).toEqual({
      id: 'rec-1',
      lineItems: [],
    });
    const ignoredItem = (
      client.getQueryData(queryKeys.suggestions.forReceipt('rec-1')) as {
        items: Array<{ id: string; status: string }>;
      }
    ).items[0];
    expect(ignoredItem).toMatchObject({ id: 'sug-2', status: 'ignored' });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.suggestions.all,
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.receipts.all,
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.reviewFlags.all,
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.products.all,
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.reports.all,
    });
  });
});
