import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import {
  createMemoryRouter,
  Link,
  MemoryRouter,
  RouterProvider,
  useLocation,
} from 'react-router';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createAppQueryClient } from '../../api/query-client';
import { QueryProvider } from '../../api/QueryProvider';
import type { components } from '../../api/schema.gen';
import { mockReceipt, mockReceiptPage, resetMockAuth } from '../../mocks/data';
import { server } from '../../mocks/server';
import {
  formatReviewFlagSummary,
  formatUncertainMatchReason,
} from './flag-reasons';
import { ReceiptsListPage } from './ReceiptsListPage';

type ReceiptSummary = components['schemas']['ReceiptSummary'];

function makeSummary(
  id: string,
  overrides: Partial<ReceiptSummary> = {},
): ReceiptSummary {
  return {
    id,
    title: 'Home shopping',
    store: {
      id: '0193a1b2-0000-7000-8000-000000000010',
      name: 'Example Market',
    },
    purchasedOn: '2026-11-12',
    currency: 'TRY',
    total: '84.50',
    status: 'ready',
    failureReason: null,
    source: 'web',
    openFlagCount: 0,
    createdAt: '2026-11-12T10:00:00Z',
    ...overrides,
  };
}

function renderListPage(initialEntry = '/receipts') {
  const client = createAppQueryClient({ staleTime: 0 });
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <QueryProvider client={client}>
        <ReceiptsListPage />
      </QueryProvider>
    </MemoryRouter>,
  );
}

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

describe('flag-reasons', () => {
  it('formats uncertain_match reasons including ambiguous_code and unknown fallback strings', () => {
    expect(formatUncertainMatchReason('size_conflict')).toMatch(/size/i);
    expect(formatUncertainMatchReason('code_name_mismatch')).toMatch(/code/i);
    expect(formatUncertainMatchReason('similar_name')).toMatch(/similar/i);
    expect(formatUncertainMatchReason('ambiguous_code')).toMatch(
      /more than one/i,
    );
    expect(formatUncertainMatchReason('future_reason_code')).toBe(
      'Automatic product matching could not decide cleanly; please confirm.',
    );

    const summary = formatReviewFlagSummary(mockReceipt.flags[0]);
    expect(summary.label).toBe('Low confidence');
    expect(summary.reason).toContain('71%');
  });
});

describe('ReceiptsListPage', () => {
  it('renders loading, first receipt actions, and error retry states', async () => {
    let attempts = 0;
    let resolvePending!: (response: Response) => void;
    let markStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });

    server.use(
      http.get('/api/v1/receipts', () => {
        attempts += 1;
        if (attempts === 1) {
          markStarted();
          return new Promise<Response>((resolve) => {
            resolvePending = resolve;
          });
        }
        if (attempts === 2) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Service Unavailable',
              status: 503,
              detail: 'database temporarily unavailable',
            },
            { status: 503 },
          );
        }
        return HttpResponse.json({ items: [], nextCursor: null });
      }),
    );

    renderListPage();

    expect(screen.getByText('Loading receipts...')).toBeInTheDocument();

    await started;
    resolvePending(
      HttpResponse.json(
        {
          type: 'about:blank',
          title: 'Service Unavailable',
          status: 503,
          detail: 'database temporarily unavailable',
        },
        { status: 503 },
      ),
    );

    await waitFor(
      () =>
        expect(screen.getByText('Could not load receipts')).toBeInTheDocument(),
      { timeout: 3000 },
    );
    expect(
      screen.getByText('database temporarily unavailable'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: 'Add your first receipt' }),
      ).toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: 'Choose photos' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Use camera' })).toBeEnabled();
  });

  it('applies drill-down filters from the URL to the receipts query', async () => {
    const recordedQueries: URLSearchParams[] = [];
    server.use(
      http.get('/api/v1/receipts', ({ request }) => {
        recordedQueries.push(new URL(request.url).searchParams);
        return HttpResponse.json({ items: [], nextCursor: null });
      }),
    );

    renderListPage(
      '/receipts?month=2026-11&categoryId=0193a1b2-0000-7000-8000-000000000020&group=discounts',
    );

    await waitFor(() => expect(recordedQueries.length).toBeGreaterThan(0));
    expect(recordedQueries[0].get('month')).toBe('2026-11');
    expect(recordedQueries[0].get('categoryId')).toBe(
      '0193a1b2-0000-7000-8000-000000000020',
    );
    expect(recordedQueries[0].get('group')).toBe('discounts');
    expect(screen.getByText('Breakdown group · Discounts')).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: /^Remove spending category filter/ }),
    );
    await waitFor(() => {
      const last = recordedQueries.at(-1);
      expect(last?.has('categoryId')).toBe(false);
      expect(last?.get('group')).toBe('discounts');
    });
    fireEvent.click(
      screen.getByRole('button', { name: /^Remove breakdown group filter/ }),
    );
    await waitFor(() => {
      const last = recordedQueries[recordedQueries.length - 1];
      expect(last.has('categoryId')).toBe(false);
      expect(last.has('group')).toBe(false);
    });
  });

  it('shows older receipts and their status when a store link omits the month', async () => {
    const row = makeSummary('older', {
      purchasedOn: '2024-01-12',
      status: 'failed',
      openFlagCount: 2,
    });
    server.use(
      http.get('/api/v1/receipts', ({ request }) => {
        const params = new URL(request.url).searchParams;
        const items =
          !params.has('month') && params.get('storeId') === row.store?.id
            ? [row]
            : [];
        return HttpResponse.json({ items, nextCursor: null });
      }),
    );
    renderListPage(`/receipts?storeId=${row.store?.id}`);
    expect(
      await screen.findByRole('heading', { name: '1 matching receipt' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /2 to check.*Failed/ }),
    ).toBeInTheDocument();
  });

  it('counts only listed receipts as left out and replaces the total when filtering', async () => {
    const row = makeSummary('first', { total: null });
    server.use(
      http.get('/api/v1/receipts', () =>
        HttpResponse.json({ items: [row], nextCursor: 'next' }),
      ),
      http.get('/api/v1/reports/monthly-spending', () =>
        HttpResponse.json({
          from: '2026-11',
          to: '2026-11',
          months: [
            {
              month: '2026-11',
              totals: [
                { amount: '2840.95', currency: 'TRY', receiptCount: 12 },
              ],
            },
          ],
          excludedReceipts: 3,
        }),
      ),
    );
    renderListPage('/receipts?month=2026-11');
    expect(
      await screen.findByRole('heading', {
        name: /Monthly spending:.*2,840.95/,
      }),
    ).toBeInTheDocument();
    // The report's 3 excluded receipts belong to the whole library.
    expect(
      screen.getByText(/At least 1 is not counted yet/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/3 are not counted/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Search receipts'), {
      target: { value: 'market' },
    });
    expect(
      await screen.findByRole('heading', { name: '1+ matching receipts' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('₺2,840.95')).not.toBeInTheDocument();
  });

  it('keeps the month, filters and search in the address, so Back restores them', async () => {
    const queries: URLSearchParams[] = [];
    server.use(
      http.get('/api/v1/receipts', ({ request }) => {
        queries.push(new URL(request.url).searchParams);
        return HttpResponse.json({
          items: [makeSummary('first')],
          nextCursor: null,
        });
      }),
    );
    function Detail() {
      const { state } = useLocation() as { state: { list: string } };
      return <Link to={`/receipts?${state.list}`}>All receipts</Link>;
    }
    const router = createMemoryRouter(
      [
        { path: '/receipts', element: <ReceiptsListPage /> },
        { path: '/receipts/:id', element: <Detail /> },
      ],
      { initialEntries: ['/receipts?month=2026-11'] },
    );
    render(
      <QueryProvider client={createAppQueryClient({ staleTime: 0 })}>
        <RouterProvider router={router} />
      </QueryProvider>,
    );
    const search = await screen.findByPlaceholderText('Search receipts');
    for (const value of ['m', 'ma', 'market']) {
      fireEvent.change(search, { target: { value } });
    }
    await waitFor(() =>
      expect(router.state.location.search).toBe('?month=2026-11&q=market'),
    );
    // One request for the finished word, none for the letters on the way.
    await waitFor(() => expect(queries.at(-1)?.get('q')).toBe('market'));
    expect(queries.some((params) => params.get('q') === 'm')).toBe(false);
    fireEvent.click(screen.getAllByLabelText('Only to check')[0]);
    await waitFor(() =>
      expect(router.state.location.search).toBe(
        '?month=2026-11&status=needs_review&q=market',
      ),
    );

    fireEvent.click(await screen.findByRole('link', { name: /Home shopping/ }));
    expect(
      await screen.findByRole('link', { name: 'All receipts' }),
    ).toHaveAttribute(
      'href',
      '/receipts?month=2026-11&status=needs_review&q=market',
    );
    await router.navigate(-1);

    expect(await screen.findByPlaceholderText('Search receipts')).toHaveValue(
      'market',
    );
    expect(screen.getAllByLabelText('Only to check')[0]).toBeChecked();
  });

  it('empties the search box when the address loses its search', async () => {
    server.use(
      http.get('/api/v1/receipts', () =>
        HttpResponse.json({ items: [makeSummary('first')], nextCursor: null }),
      ),
    );
    const router = createMemoryRouter(
      [{ path: '/receipts', element: <ReceiptsListPage /> }],
      { initialEntries: ['/receipts?q=market'] },
    );
    render(
      <QueryProvider client={createAppQueryClient({ staleTime: 0 })}>
        <RouterProvider router={router} />
      </QueryProvider>,
    );
    const search = await screen.findByPlaceholderText('Search receipts');
    expect(search).toHaveValue('market');
    await router.navigate('/receipts');
    await waitFor(() => expect(search).toHaveValue(''));
  });

  it('filters by month, status, store, search text and loads next cursor page', async () => {
    const receiptA = makeSummary('0193a1b2-0000-7000-8000-000000000101', {
      title: 'Weekly groceries',
      total: '124.90',
      status: 'needs_review',
      openFlagCount: 2,
    });
    const receiptB = makeSummary('0193a1b2-0000-7000-8000-000000000102', {
      title: 'Bakery stop',
      store: {
        id: '0193a1b2-0000-7000-8000-000000000011',
        name: 'Corner Bakery',
      },
      purchasedOn: '2026-10-28',
      total: '36.00',
      status: 'ready',
      openFlagCount: 0,
    });

    const recordedQueries: URLSearchParams[] = [];

    server.use(
      http.get('/api/v1/stores', ({ request }) => {
        if (new URL(request.url).searchParams.get('cursor') === 'next-store') {
          return HttpResponse.json({
            items: [{ ...receiptB.store, receiptCount: 2 }],
            nextCursor: null,
          });
        }
        return HttpResponse.json({
          items: [
            {
              id: '0193a1b2-0000-7000-8000-000000000010',
              name: 'Example Market',
              receiptCount: 4,
            },
          ],
          nextCursor: 'next-store',
        });
      }),
      http.get('/api/v1/receipts', ({ request }) => {
        const params = new URL(request.url).searchParams;
        recordedQueries.push(params);
        if (params.get('cursor') === 'cursor-2') {
          return HttpResponse.json({
            items: [receiptB],
            nextCursor: null,
          });
        }
        if (
          params.get('month') === '2026-10' &&
          params.get('status') === 'ready' &&
          params.get('storeId') === '0193a1b2-0000-7000-8000-000000000011' &&
          params.get('q') === 'bakery'
        ) {
          return HttpResponse.json({
            items: [receiptB],
            nextCursor: null,
          });
        }
        if (params.get('month') || params.get('status') || params.get('q')) {
          return HttpResponse.json({ items: [], nextCursor: null });
        }
        return HttpResponse.json({
          items: [receiptA],
          nextCursor: 'cursor-2',
        });
      }),
    );

    renderListPage('/receipts?month=all');

    await waitFor(() =>
      expect(
        screen.getByRole('link', { name: /Weekly groceries/ }),
      ).toBeInTheDocument(),
    );
    expect(
      screen.getByRole('link', { name: /Weekly groceries/ }),
    ).toHaveAttribute('href', `/receipts/${receiptA.id}`);
    expect(screen.getByText('2 to check')).toBeInTheDocument();
    expect(screen.getByText('November 12, 2026')).toBeInTheDocument();
    const monthAndStatus = screen.getByRole('button', {
      name: 'Month and status',
    });
    const receiptLink = screen.getByRole('link', { name: /Weekly groceries/ });
    expect(monthAndStatus.compareDocumentPosition(receiptLink)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));

    await waitFor(() =>
      expect(
        screen.getByRole('link', { name: /Bakery stop/ }),
      ).toBeInTheDocument(),
    );
    expect(
      screen.getByRole('link', { name: /Weekly groceries/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Load more' }),
    ).not.toBeInTheDocument();

    fireEvent.click(monthAndStatus);
    const filters = within(
      screen.getByRole('dialog', { name: 'Filter receipts' }),
    );
    await waitFor(() =>
      expect(
        filters.getByRole('option', { name: 'Corner Bakery' }),
      ).toBeInTheDocument(),
    );

    fireEvent.change(filters.getByLabelText('Month'), {
      target: { value: '2026-10' },
    });
    fireEvent.change(filters.getByLabelText('Status'), {
      target: { value: 'ready' },
    });
    fireEvent.change(filters.getByLabelText('Store'), {
      target: { value: '0193a1b2-0000-7000-8000-000000000011' },
    });
    fireEvent.click(filters.getByRole('button', { name: 'Done' }));
    fireEvent.change(screen.getByPlaceholderText('Search receipts'), {
      target: { value: 'bakery' },
    });

    await waitFor(() => {
      const last = recordedQueries[recordedQueries.length - 1];
      expect(last?.get('month')).toBe('2026-10');
      expect(last?.get('status')).toBe('ready');
      expect(last?.get('storeId')).toBe('0193a1b2-0000-7000-8000-000000000011');
      expect(last?.get('q')).toBe('bakery');
    });
    expect(
      screen.queryByRole('link', { name: /Weekly groceries/ }),
    ).not.toBeInTheDocument();
    expect(
      await screen.findByRole('link', { name: /Bakery stop/ }),
    ).toBeInTheDocument();

    const active = within(screen.getByRole('list', { name: 'Active filters' }));
    for (const [name, label] of [
      ['month', 'October 2026'],
      ['status', 'Ready'],
      ['store', 'Corner Bakery'],
      ['search', 'bakery'],
    ]) {
      expect(
        active.getByRole('button', {
          name: new RegExp(`^Remove ${name} filter`),
        }),
      ).toHaveTextContent(label);
    }
    fireEvent.click(
      active.getByRole('button', { name: /^Remove month filter/ }),
    );
    await waitFor(() => {
      const last = recordedQueries.at(-1);
      expect(last?.has('month')).toBe(false);
      expect(last?.get('status')).toBe('ready');
      expect(last?.get('storeId')).toBe(receiptB.store?.id);
      expect(last?.get('q')).toBe('bakery');
    });
    fireEvent.click(
      active.getByRole('button', { name: /^Remove search filter/ }),
    );
    expect(screen.getByPlaceholderText('Search receipts')).toHaveValue('');

    // Clear filters shows initial receipts again
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
    const reopenedFilters = within(
      screen.getByRole('dialog', { name: 'Filter receipts' }),
    );
    fireEvent.click(
      reopenedFilters.getByRole('button', { name: 'Clear filters' }),
    );
    fireEvent.click(reopenedFilters.getByRole('button', { name: 'Done' }));
    await waitFor(() =>
      expect(
        screen.getByRole('link', { name: /Weekly groceries/ }),
      ).toBeInTheDocument(),
    );

    // Reference default mockReceiptPage import check stays valid
    expect(mockReceiptPage.items.length).toBeGreaterThan(0);
  });
});
