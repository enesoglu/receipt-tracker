import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiError, api, unwrap } from '../api/client';
import { createAppQueryClient } from '../api/query-client';
import { AppRouterContent } from '../app/AppRouterContent';
import { resetMockAuth, setMockAuthMode } from './data';
import { server } from './server';

beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' });
});

afterEach(() => {
  server.resetHandlers();
  resetMockAuth();
});

afterAll(() => {
  server.close();
});

describe('MSW API handlers', () => {
  it('handles every OpenAPI operation through the generated client', async () => {
    const me = await unwrap(api.GET('/me'));
    expect(me.email).toBe('ada@example.com');

    const upload = await unwrap(
      api.POST('/receipts', {
        body: { files: [] },
        bodySerializer: () => new FormData(),
      }),
    );
    expect(upload.results).toHaveLength(3);

    const receiptPage = await unwrap(api.GET('/receipts'));
    expect(receiptPage.items).toHaveLength(2);

    const receipt = await unwrap(
      api.GET('/receipts/{receiptId}', {
        params: { path: { receiptId: '0193a1b2-0000-7000-8000-000000000100' } },
      }),
    );
    expect(receipt.lineItems).toHaveLength(4);

    await expect(
      unwrap(
        api.GET('/receipts/{receiptId}', {
          params: { path: { receiptId: 'missing' } },
        }),
      ),
    ).rejects.toBeInstanceOf(ApiError);

    const updatedReceipt = await unwrap(
      api.PUT('/receipts/{receiptId}', {
        params: { path: { receiptId: receipt.id } },
        body: {
          title: 'Updated trip',
          currency: 'TRY',
          branchName: 'Kızılay',
        },
      }),
    );
    expect(updatedReceipt.title).toBe('Updated trip');
    expect(updatedReceipt.branchName).toBe('Kızılay');

    const reprocessed = await unwrap(
      api.POST('/receipts/{receiptId}/reprocess', {
        params: { path: { receiptId: receipt.id } },
      }),
    );
    expect(reprocessed.status).toBe('queued');

    const filteredByStatus = await unwrap(
      api.GET('/receipts', { params: { query: { status: 'queued' } } }),
    );
    expect(filteredByStatus.items).toHaveLength(1);
    expect(filteredByStatus.items[0].status).toBe('queued');

    const filteredBySearch = await unwrap(
      api.GET('/receipts', { params: { query: { q: 'ayran' } } }),
    );
    expect(filteredBySearch.items).toHaveLength(1);
    expect(filteredBySearch.items[0].id).toBe(
      '0193a1b2-0000-7000-8000-000000000100',
    );

    const imageRes = await api.GET('/receipts/{receiptId}/images/{imageId}', {
      params: {
        path: {
          receiptId: receipt.id,
          imageId: '0193a1b2-0000-7000-8000-000000000110',
        },
      },
      parseAs: 'arrayBuffer',
    });
    expect(imageRes.response.status).toBe(200);
    expect(imageRes.data).toBeInstanceOf(ArrayBuffer);

    const withLine = await unwrap(
      api.POST('/receipts/{receiptId}/line-items', {
        params: { path: { receiptId: receipt.id } },
        body: { name: 'Yogurt', lineTotal: '40.00' },
      }),
    );
    expect(withLine.lineItems).toHaveLength(5);

    const editedLine = await unwrap(
      api.PUT('/receipts/{receiptId}/line-items/{lineItemId}', {
        params: {
          path: {
            receiptId: receipt.id,
            lineItemId: receipt.lineItems[0].id,
          },
        },
        body: { name: 'Ayran 1 l', lineTotal: '84.50' },
      }),
    );
    expect(editedLine.lineItems[0].name).toBe('Ayran 1 l');

    const removedLine = await unwrap(
      api.DELETE('/receipts/{receiptId}/line-items/{lineItemId}', {
        params: {
          path: {
            receiptId: receipt.id,
            lineItemId: receipt.lineItems[0].id,
          },
        },
      }),
    );
    expect(removedLine.lineItems).toHaveLength(3);

    await unwrap(
      api.DELETE('/receipts/{receiptId}', {
        params: { path: { receiptId: receipt.id } },
      }),
    );

    const flags = await unwrap(api.GET('/review-flags'));
    expect(flags.totalOpen).toBe(3);

    const resolved = await unwrap(
      api.POST('/review-flags/{flagId}/resolve', {
        params: { path: { flagId: flags.items[0].flag.id } },
        body: { action: 'accept' },
      }),
    );
    expect(resolved.openFlagCount).toBe(2);

    const products = await unwrap(api.GET('/products'));
    expect(products.items).toHaveLength(2);

    const product = await unwrap(
      api.GET('/products/{productId}', {
        params: { path: { productId: products.items[0].id } },
      }),
    );
    expect(product.aliases).toHaveLength(2);

    const updatedProduct = await unwrap(
      api.PUT('/products/{productId}', {
        params: { path: { productId: product.id } },
        body: { canonicalName: 'Ayran 1 l' },
      }),
    );
    expect(updatedProduct.canonicalName).toBe('Ayran 1 l');

    const merged = await unwrap(
      api.POST('/products/{productId}/merge', {
        params: { path: { productId: product.id } },
        body: { sourceProductId: '0193a1b2-0000-7000-8000-000000000405' },
      }),
    );
    expect(merged.id).toBe(product.id);

    const split = await unwrap(
      api.POST('/products/{productId}/split', {
        params: { path: { productId: product.id } },
        body: {
          aliasIds: [product.aliases[1].id],
          canonicalName: 'Ayran 2 l',
        },
      }),
    );
    expect(split.canonicalName).toBe('Ayran 2 l');

    const history = await unwrap(
      api.GET('/products/{productId}/price-history', {
        params: { path: { productId: product.id } },
      }),
    );
    expect(history.points).toHaveLength(3);

    const stores = await unwrap(api.GET('/stores'));
    expect(stores.items).toHaveLength(2);

    const updatedStore = await unwrap(
      api.PUT('/stores/{storeId}', {
        params: { path: { storeId: stores.items[0].id } },
        body: { name: 'Corner Market' },
      }),
    );
    expect(updatedStore.name).toBe('Corner Market');

    const createdStore = await unwrap(
      api.POST('/stores', { body: { name: 'Migros Jet' } }),
    );
    expect(createdStore.receiptCount).toBe(0);
    expect(createdStore.vkn).toBeNull();

    const detail = await unwrap(
      api.GET('/stores/{storeId}', {
        params: { path: { storeId: stores.items[1].id } },
      }),
    );
    expect(detail.name).toBe('Example Market');
    expect(detail.aliases).toHaveLength(2);
    expect(detail.branches.map((branch) => branch.name)).toEqual([
      'Çankaya',
      'Kızılay',
    ]);

    const mergedStore = await unwrap(
      api.POST('/stores/{storeId}/merge', {
        params: { path: { storeId: stores.items[1].id } },
        body: { sourceId: stores.items[0].id },
      }),
    );
    expect(mergedStore.receiptCount).toBe(17);
    expect(mergedStore.vkn).toBe('1234567890');

    const afterMerge = await unwrap(api.GET('/stores'));
    expect(afterMerge.items.map((store) => store.name)).toEqual([
      'Example Market',
      'Migros Jet',
    ]);

    await expect(
      unwrap(
        api.DELETE('/stores/{storeId}', {
          params: { path: { storeId: stores.items[1].id } },
        }),
      ),
    ).rejects.toMatchObject({ status: 409 });

    await unwrap(
      api.DELETE('/stores/{storeId}', {
        params: { path: { storeId: createdStore.id } },
      }),
    );

    const afterDelete = await unwrap(api.GET('/stores'));
    expect(afterDelete.items).toHaveLength(1);

    const categories = await unwrap(api.GET('/categories'));
    expect(categories.items).toHaveLength(2);

    const createdCategory = await unwrap(
      api.POST('/categories', { body: { name: 'Beverages' } }),
    );
    expect(createdCategory.name).toBe('Beverages');

    const updatedCategory = await unwrap(
      api.PUT('/categories/{categoryId}', {
        params: { path: { categoryId: categories.items[0].id } },
        body: { name: 'Bread & Bakery' },
      }),
    );
    expect(updatedCategory.name).toBe('Bread & Bakery');

    await unwrap(
      api.DELETE('/categories/{categoryId}', {
        params: { path: { categoryId: categories.items[0].id } },
      }),
    );

    const spending = await unwrap(
      api.GET('/reports/monthly-spending', {
        params: { query: { from: '2026-10', to: '2026-11' } },
      }),
    );
    expect(spending.months).toHaveLength(2);

    const breakdown = await unwrap(
      api.GET('/reports/month-breakdown', {
        params: { query: { month: '2026-11', groupBy: 'store' } },
      }),
    );
    expect(breakdown.groupBy).toBe('store');

    const settings = await unwrap(api.GET('/settings'));
    expect(settings.defaultCurrency).toBe('TRY');

    const updatedSettings = await unwrap(
      api.PUT('/settings', {
        body: {
          defaultCurrency: 'EUR',
          defaultReceiptTitle: 'Groceries',
          llmSuggestionsEnabled: true,
        },
      }),
    );
    expect(updatedSettings.defaultCurrency).toBe('EUR');

    const usage = await unwrap(api.GET('/usage'));
    expect(usage.pagesLimit).toBe(500);

    const storage = await unwrap(api.GET('/storage'));
    expect(storage.drive).toBe('ok');

    await unwrap(api.DELETE('/storage/connection'));

    await unwrap(api.POST('/auth/logout'));
    await expect(unwrap(api.GET('/me'))).rejects.toMatchObject({ status: 401 });
  });

  it('renders SignInPage when signed out and access is closed', async () => {
    setMockAuthMode('signed_out');
    const client = createAppQueryClient({ staleTime: 0 });
    const { unmount } = render(
      <MemoryRouter initialEntries={['/receipts']}>
        <AppRouterContent queryClient={client} />
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(
        screen.getByRole('link', { name: 'Sign in with Google' }),
      ).toHaveAttribute('href', '/auth/google/login'),
    );
    unmount();

    setMockAuthMode('access_closed');
    const closedClient = createAppQueryClient({ staleTime: 0 });
    render(
      <MemoryRouter initialEntries={['/receipts']}>
        <AppRouterContent queryClient={closedClient} />
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('Access is closed'),
    );
  });

  it('renders the header review count and signs out from More against MSW', async () => {
    setMockAuthMode('signed_in');
    const client = createAppQueryClient({ staleTime: 0 });
    render(
      <MemoryRouter initialEntries={['/receipts']}>
        <AppRouterContent queryClient={client} />
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(
        screen.getByRole('heading', { level: 1, name: 'Receipts' }),
      ).toBeInTheDocument(),
    );
    expect(
      await screen.findByRole('link', { name: 'Review 3' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByText('More'));
    fireEvent.click(screen.getByRole('link', { name: 'Settings' }));
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { level: 1, name: 'Settings' }),
      ).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByText('More'));
    fireEvent.click(screen.getAllByRole('button', { name: 'Sign out' })[0]);

    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: 'receipt' }),
      ).toBeInTheDocument(),
    );
  });

  it('tracks multipart uploads and advances polled statuses across requests', async () => {
    const upload = await unwrap(
      api.POST('/receipts', {
        body: { files: [] },
        bodySerializer: () => {
          const form = new FormData();
          form.append(
            'files',
            new File(['a'], 'ready.jpg', { type: 'image/jpeg' }),
          );
          form.append('files', new File(['b'], 'review.heic', { type: '' }));
          form.append(
            'files',
            new File(['c'], 'notes.pdf', { type: 'application/pdf' }),
          );
          return form;
        },
      }),
    );

    expect(upload.results).toHaveLength(3);
    expect(upload.results[0]).toMatchObject({
      outcome: 'created',
      error: null,
    });
    expect(upload.results[1]).toMatchObject({
      outcome: 'created',
      error: null,
    });
    expect(upload.results[2]).toMatchObject({ outcome: 'rejected' });

    const ids = upload.results
      .map((entry) => entry.receiptId)
      .filter((id): id is string => id !== null);

    const firstPoll = await unwrap(
      api.GET('/receipts', { params: { query: { ids } } }),
    );
    expect(firstPoll.items.map((item) => item.status)).toEqual([
      'processing',
      'processing',
    ]);

    const secondPoll = await unwrap(
      api.GET('/receipts', { params: { query: { ids } } }),
    );
    expect(secondPoll.items.map((item) => item.status)).toEqual([
      'needs_review',
      'ready',
    ]);
  });
});
