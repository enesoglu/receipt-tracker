import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { createAppQueryClient } from '../../api/query-client';
import { QueryProvider } from '../../api/QueryProvider';
import { queryKeys } from '../../api/query-keys';
import type { components } from '../../api/schema.gen';
import { Dialog } from '../../components/ui/Dialog';
import {
  mockReceipt,
  mockReceiptPage,
  resetMockAuth,
  resetMockState,
} from '../../mocks/data';
import { server } from '../../mocks/server';
import { ReviewQueuePage } from './ReviewQueuePage';

type ReviewFlag = components['schemas']['ReviewFlag'];
type ReviewFlagEntry = components['schemas']['ReviewFlagEntry'];

const BASE_RECEIPT_SUMMARY = mockReceiptPage.items[1];
const BASE_LINE_ITEM = mockReceipt.lineItems[1];
const observeResize = vi.fn<(element: Element, resize: () => void) => void>();
const disconnectResize = vi.fn();

function makeEntry(
  id: string,
  flag: components['schemas']['ReviewFlag'],
  lineItem: components['schemas']['LineItem'] | null = BASE_LINE_ITEM,
): ReviewFlagEntry {
  return {
    flag: { ...flag, id },
    receipt: BASE_RECEIPT_SUMMARY,
    lineItem,
  };
}

function renderReviewPage(client = createAppQueryClient({ staleTime: 0 })) {
  return render(
    <MemoryRouter initialEntries={['/review']}>
      <QueryProvider client={client}>
        <Routes>
          <Route path="/review" element={<ReviewQueuePage />} />
          <Route path="/receipts" element={<h1>Receipts page target</h1>} />
          <Route
            path="/receipts/:receiptId"
            element={<h1>Receipt detail target</h1>}
          />
        </Routes>
      </QueryProvider>
    </MemoryRouter>,
  );
}

function makeFlag<K extends ReviewFlag['kind']>(
  kind: K,
  detail: Extract<ReviewFlag, { kind: K }>['detail'],
) {
  return {
    id: kind,
    receiptId: BASE_RECEIPT_SUMMARY.id,
    lineItemId: null,
    kind,
    detail,
    resolvedAt: null,
    resolution: null,
    createdAt: '2026-11-02T16:05:31Z',
  } as Extract<ReviewFlag, { kind: K }>;
}

function renderQueue(items: ReviewFlagEntry[]) {
  server.use(
    http.get('/api/v1/review-flags', () =>
      HttpResponse.json({ items, nextCursor: null, totalOpen: items.length }),
    ),
  );
  return renderReviewPage();
}

beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' });
});

beforeEach(() => {
  observeResize.mockClear();
  disconnectResize.mockClear();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private resize: () => void) {}

      observe(element: Element) {
        observeResize(element, this.resize);
      }

      disconnect = disconnectResize;
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  server.resetHandlers();
  resetMockState();
  resetMockAuth();
});

afterAll(() => {
  server.close();
});

describe('ReviewQueuePage', () => {
  it.each([
    ['purchased_on', 'Date'],
    ['total', 'Total'],
  ] as const)(
    'tracks the action bar and scrolls the focused field clear for %s',
    async (field, label) => {
      const { unmount } = renderQueue([
        makeEntry('missing-value', makeFlag('missing_field', { field }), null),
      ]);
      const input = await screen.findByLabelText(label);
      const save = screen.getByRole('button', {
        name: `Save ${label.toLowerCase()}`,
      });
      const [bar, resize] = observeResize.mock.lastCall ?? [];
      if (!(bar instanceof HTMLElement) || !resize) throw new Error('No bar');
      expect(bar).toContainElement(save);

      const layout = input.closest<HTMLElement>('.receipt-review-layout');
      bar.getBoundingClientRect = () => new DOMRect(0, 0, 360, 160);
      resize();
      expect(
        layout?.style.getPropertyValue('--receipt-review-bar-height'),
      ).toBe('160px');
      bar.getBoundingClientRect = () => new DOMRect(0, 0, 360, 188);
      resize();
      expect(
        layout?.style.getPropertyValue('--receipt-review-bar-height'),
      ).toBe('188px');

      input.scrollIntoView = vi.fn();
      save.scrollIntoView = vi.fn();
      bar.style.position = 'fixed';
      fireEvent.focus(input);
      expect(input.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
      fireEvent.focus(save);
      expect(save.scrollIntoView).not.toHaveBeenCalled();

      bar.style.position = 'static';
      fireEvent.focus(input);
      expect(input.scrollIntoView).toHaveBeenCalledTimes(1);
      unmount();
      expect(disconnectResize).toHaveBeenCalledOnce();
    },
  );

  it('renders loading, error retry, and empty state linking to /receipts', async () => {
    let attempts = 0;
    let resolvePending!: (response: Response) => void;
    let markStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });

    server.use(
      http.get('/api/v1/review-flags', () => {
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
              type: 'https://receipt-tracker.example/problems/unavailable',
              title: 'Service unavailable',
              status: 503,
              detail: 'Queue service unavailable',
            },
            {
              status: 503,
              headers: { 'Content-Type': 'application/problem+json' },
            },
          );
        }
        return HttpResponse.json({ items: [], nextCursor: null, totalOpen: 0 });
      }),
    );

    renderReviewPage();

    await started;
    expect(screen.getByText('Loading review queue...')).toBeInTheDocument();

    resolvePending(
      HttpResponse.json(
        {
          type: 'https://receipt-tracker.example/problems/unavailable',
          title: 'Service unavailable',
          status: 503,
          detail: 'Queue service unavailable',
        },
        {
          status: 503,
          headers: { 'Content-Type': 'application/problem+json' },
        },
      ),
    );

    await waitFor(
      () =>
        expect(
          screen.getByText('Could not load review queue'),
        ).toBeInTheDocument(),
      { timeout: 3000 },
    );

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() =>
      expect(screen.getByText('Review queue is clear')).toBeInTheDocument(),
    );
    expect(
      screen.getByRole('link', { name: 'Browse receipts' }),
    ).toHaveAttribute('href', '/receipts');
  });

  it('resolves all eight flag kinds with tailored controls, live previews, and ambiguous_code copy', async () => {
    const receiptId = BASE_RECEIPT_SUMMARY.id;
    const queue: ReviewFlagEntry[] = [
      makeEntry(
        '0193a1b2-0000-7000-8000-000000000901',
        {
          id: '0193a1b2-0000-7000-8000-000000000901',
          receiptId,
          lineItemId: null,
          kind: 'uncertain_match',
          detail: {
            reason:
              'ambiguous_code' as components['schemas']['UncertainMatchReason'],
            candidates: [
              {
                productId: '0193a1b2-0000-7000-8000-000000000403',
                canonicalName: 'Ekmek 350 g',
                sizeValue: '350',
                sizeUnit: 'g',
                score: 0.88,
              },
              {
                productId: '0193a1b2-0000-7000-8000-000000000404',
                canonicalName: 'Kepekli ekmek 400 g',
                sizeValue: '400',
                sizeUnit: 'g',
                score: 0.65,
              },
            ],
          },
          resolvedAt: null,
          resolution: null,
          createdAt: '2026-11-02T16:05:31Z',
        },
        BASE_LINE_ITEM,
      ),
      makeEntry(
        '0193a1b2-0000-7000-8000-000000000902',
        {
          id: '0193a1b2-0000-7000-8000-000000000902',
          receiptId,
          lineItemId: null,
          kind: 'low_confidence',
          detail: { field: 'store', confidence: 0.61 },
          resolvedAt: null,
          resolution: null,
          createdAt: '2026-11-02T16:05:31Z',
        },
        null,
      ),
      makeEntry(
        '0193a1b2-0000-7000-8000-000000000908',
        {
          id: '0193a1b2-0000-7000-8000-000000000908',
          receiptId,
          lineItemId: null,
          kind: 'new_store',
          detail: {
            field: 'store',
            name: 'Migros Jet Şişli',
            storeId: '0193a1b2-0000-7000-8000-000000000012',
          },
          resolvedAt: null,
          resolution: null,
          createdAt: '2026-11-02T16:05:31Z',
        },
        null,
      ),
      makeEntry(
        '0193a1b2-0000-7000-8000-000000000903',
        {
          id: '0193a1b2-0000-7000-8000-000000000903',
          receiptId,
          lineItemId: null,
          kind: 'missing_field',
          detail: { field: 'purchased_on' },
          resolvedAt: null,
          resolution: null,
          createdAt: '2026-11-02T16:05:31Z',
        },
        null,
      ),
      makeEntry(
        '0193a1b2-0000-7000-8000-000000000904',
        {
          id: '0193a1b2-0000-7000-8000-000000000904',
          receiptId,
          lineItemId: BASE_LINE_ITEM.id,
          kind: 'line_math',
          detail: {
            quantity: '2',
            unitPrice: '15.00',
            lineTotal: '28.00',
            expectedTotal: '30.00',
          },
          resolvedAt: null,
          resolution: null,
          createdAt: '2026-11-02T16:05:31Z',
        },
        BASE_LINE_ITEM,
      ),
      makeEntry(
        '0193a1b2-0000-7000-8000-000000000905',
        {
          id: '0193a1b2-0000-7000-8000-000000000905',
          receiptId,
          lineItemId: null,
          kind: 'sum_mismatch',
          detail: {
            lineSum: '125.00',
            total: '129.40',
            difference: '4.40',
          },
          resolvedAt: null,
          resolution: null,
          createdAt: '2026-11-02T16:05:31Z',
        },
        null,
      ),
      makeEntry(
        '0193a1b2-0000-7000-8000-000000000906',
        {
          id: '0193a1b2-0000-7000-8000-000000000906',
          receiptId,
          lineItemId: BASE_LINE_ITEM.id,
          kind: 'code_conflict',
          detail: {
            code: '8690001234',
            codeProduct: {
              productId: '0193a1b2-0000-7000-8000-000000000408',
              canonicalName: 'Wholewheat bread 400 g',
              sizeValue: '400',
              sizeUnit: 'g',
              score: 0.72,
            },
            nameProduct: {
              productId: '0193a1b2-0000-7000-8000-000000000409',
              canonicalName: 'White loaf 350 g',
              sizeValue: '350',
              sizeUnit: 'g',
              score: 0.91,
            },
          },
          resolvedAt: null,
          resolution: null,
          createdAt: '2026-11-02T16:05:31Z',
        },
        BASE_LINE_ITEM,
      ),
      makeEntry(
        '0193a1b2-0000-7000-8000-000000000907',
        {
          id: '0193a1b2-0000-7000-8000-000000000907',
          receiptId,
          lineItemId: null,
          kind: 'possible_duplicate',
          detail: {
            otherReceiptId: '0193a1b2-0000-7000-8000-000000000199',
          },
          resolvedAt: null,
          resolution: null,
          createdAt: '2026-11-02T16:05:31Z',
        },
        null,
      ),
    ];

    let activeQueue = [...queue];
    const submittedPayloads: Array<{ flagId: string; body: unknown }> = [];

    server.use(
      http.get('/api/v1/review-flags', () =>
        HttpResponse.json({
          items: activeQueue,
          nextCursor: null,
          totalOpen: activeQueue.length,
        }),
      ),
      http.post(
        '/api/v1/review-flags/:flagId/resolve',
        async ({ request, params }) => {
          const body = await request.json();
          const flagId = String(params.flagId);
          submittedPayloads.push({ flagId, body });
          activeQueue = activeQueue.filter((item) => item.flag.id !== flagId);
          return HttpResponse.json({
            ...mockReceipt,
            openFlagCount: activeQueue.length,
          });
        },
      ),
    );

    renderReviewPage();

    // 1. uncertain_match (ambiguous_code) + live preview when switching to new product
    await waitFor(() => expect(screen.getByText('1 of 8')).toBeInTheDocument());
    fireEvent.click(
      await screen.findByText('Invoice number, ETTN and tax number'),
    );
    await waitFor(() =>
      expect(screen.getByText('T112026000000000')).toBeInTheDocument(),
    );
    expect(
      screen.getByText('1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d'),
    ).toBeInTheDocument();
    expect(screen.getByText('1234567890')).toBeInTheDocument();
    expect(screen.getByText(/Invoice number:/i)).toBeInTheDocument();
    expect(
      screen.getByText(
        /product code is shared by more than one existing product/i,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Links "Ekmek" to existing product "Ekmek 350 g"/i),
    ).toBeVisible();

    fireEvent.click(screen.getByLabelText(/None of these/i));
    const nameInput = screen.getByLabelText(/New product name/i);
    fireEvent.change(nameInput, { target: { value: 'Village loaf 500 g' } });
    expect(
      screen.getByText(/Creates a new product named "Village loaf 500 g"/i),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Create product' }));

    // 2. low_confidence
    await waitFor(() => expect(screen.getByText('1 of 7')).toBeInTheDocument());
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirm as extracted' }),
    );

    // 3. new_store
    await waitFor(() => expect(screen.getByText('1 of 6')).toBeInTheDocument());
    expect(screen.getByText('Migros Jet Şişli')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm new store' }));

    // 4. missing_field
    await waitFor(() => expect(screen.getByText('1 of 5')).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Date'), {
      target: { value: '2026-11-05' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save date' }));

    // 5. line_math
    await waitFor(() => expect(screen.getByText('1 of 4')).toBeInTheDocument());
    fireEvent.click(
      screen.getByRole('button', { name: 'Accept printed total' }),
    );

    // 6. sum_mismatch
    await waitFor(() => expect(screen.getByText('1 of 3')).toBeInTheDocument());
    expect(
      screen.getByRole('link', { name: 'Correct the total' }),
    ).toHaveAttribute('href', `/receipts/${receiptId}?edit=details`);
    fireEvent.click(screen.getByRole('button', { name: 'Accept difference' }));

    // 7. code_conflict (choose second option nameProduct)
    await waitFor(() => expect(screen.getByText('1 of 2')).toBeInTheDocument());
    fireEvent.click(screen.getByLabelText(/White loaf 350 g/i));
    fireEvent.click(screen.getByRole('button', { name: 'Use this product' }));

    // 8. possible_duplicate
    await waitFor(() => expect(screen.getByText('1 of 1')).toBeInTheDocument());
    expect(
      screen.getByRole('link', { name: 'Open the other receipt' }),
    ).toHaveAttribute('href', '/receipts/0193a1b2-0000-7000-8000-000000000199');
    fireEvent.click(screen.getByRole('button', { name: 'Keep both receipts' }));

    await waitFor(() =>
      expect(screen.getByText('Review queue is clear')).toBeInTheDocument(),
    );

    expect(submittedPayloads).toEqual([
      {
        flagId: '0193a1b2-0000-7000-8000-000000000901',
        body: {
          action: 'different_product',
          canonicalName: 'Village loaf 500 g',
        },
      },
      {
        flagId: '0193a1b2-0000-7000-8000-000000000902',
        body: { action: 'confirm' },
      },
      {
        flagId: '0193a1b2-0000-7000-8000-000000000908',
        body: { action: 'confirm' },
      },
      {
        flagId: '0193a1b2-0000-7000-8000-000000000903',
        body: { action: 'correct', purchasedOn: '2026-11-05' },
      },
      {
        flagId: '0193a1b2-0000-7000-8000-000000000904',
        body: { action: 'accept' },
      },
      {
        flagId: '0193a1b2-0000-7000-8000-000000000905',
        body: { action: 'accept' },
      },
      {
        flagId: '0193a1b2-0000-7000-8000-000000000906',
        body: {
          action: 'same_product',
          productId: '0193a1b2-0000-7000-8000-000000000409',
          rememberName: true,
        },
      },
      {
        flagId: '0193a1b2-0000-7000-8000-000000000907',
        body: { action: 'accept' },
      },
    ]);
  });

  it('keeps the active flag across refetches and only handles unguarded shortcuts', async () => {
    const resolved: string[] = [];
    let queue: ReviewFlagEntry[] = [
      makeEntry('0193a1b2-0000-7000-8000-000000000911', {
        id: '0193a1b2-0000-7000-8000-000000000911',
        receiptId: BASE_RECEIPT_SUMMARY.id,
        lineItemId: BASE_LINE_ITEM.id,
        kind: 'uncertain_match',
        detail: {
          reason: 'similar_name',
          candidates: [
            {
              productId: '0193a1b2-0000-7000-8000-000000000403',
              canonicalName: 'Ekmek 350 g',
              sizeValue: '350',
              sizeUnit: 'g',
              score: 0.78,
            },
          ],
        },
        resolvedAt: null,
        resolution: null,
        createdAt: '2026-11-02T16:05:31Z',
      }),
      makeEntry(
        '0193a1b2-0000-7000-8000-000000000912',
        {
          id: '0193a1b2-0000-7000-8000-000000000912',
          receiptId: BASE_RECEIPT_SUMMARY.id,
          lineItemId: null,
          kind: 'low_confidence',
          detail: { field: 'store', confidence: 0.68 },
          resolvedAt: null,
          resolution: null,
          createdAt: '2026-11-02T16:05:31Z',
        },
        null,
      ),
    ];

    const client = createAppQueryClient({ staleTime: 0 });
    let finishResolution!: () => void;
    const pendingResolution = new Promise<void>((resolve) => {
      finishResolution = resolve;
    });
    server.use(
      http.get('/api/v1/review-flags', () =>
        HttpResponse.json({
          items: queue,
          nextCursor: null,
          totalOpen: queue.length,
        }),
      ),
      http.post('/api/v1/review-flags/:flagId/resolve', async ({ params }) => {
        const flagId = String(params.flagId);
        resolved.push(flagId);
        await pendingResolution;
        queue = queue.filter((entry) => entry.flag.id !== flagId);
        return HttpResponse.json({
          ...mockReceipt,
          openFlagCount: queue.length,
        });
      }),
    );

    renderReviewPage(client);

    await waitFor(() => expect(screen.getByText('1 of 2')).toBeInTheDocument());
    expect(
      screen.getByRole('link', { name: 'Back to receipts' }),
    ).toHaveAttribute('href', '/receipts');

    const guards = [
      { repeat: true },
      { ctrlKey: true },
      { metaKey: true },
      { altKey: true },
    ];
    for (const guard of guards) {
      for (const key of ['n', 'p', 'c']) {
        expect(fireEvent.keyDown(document.body, { key, ...guard })).toBe(true);
      }
    }
    const modal = render(
      <Dialog open title="Another dialog" onClose={() => {}} />,
    );
    for (const key of ['n', 'p', 'c']) {
      expect(fireEvent.keyDown(document.body, { key })).toBe(true);
    }
    modal.unmount();
    expect(screen.getByText('1 of 2')).toBeInTheDocument();

    // Pressing "n" advances to Flag 2 of 2.
    fireEvent.keyDown(document.body, { key: 'n' });
    expect(screen.getByText('2 of 2')).toBeInTheDocument();

    // Pressing "p" goes back, and both directions wrap around.
    fireEvent.keyDown(document.body, { key: 'p' });
    expect(screen.getByText('1 of 2')).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: 'p' });
    expect(screen.getByText('2 of 2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(screen.getByText('1 of 2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    fireEvent.click(screen.getByRole('button', { name: 'Previous question' }));
    expect(screen.getByText('1 of 2')).toBeInTheDocument();
    // On the first question the arrow wraps to the last one, as P does.
    fireEvent.click(screen.getByRole('button', { name: 'Previous question' }));

    // Typing "c", "n" or "p" inside an input must NOT resolve or skip.
    const storeInput = screen.getByLabelText(/Correct store/i);
    storeInput.focus();
    fireEvent.keyDown(storeInput, { key: 'c' });
    fireEvent.keyDown(storeInput, { key: 'n' });
    fireEvent.keyDown(storeInput, { key: 'p' });
    expect(resolved).toHaveLength(0);
    expect(screen.getByText('2 of 2')).toBeInTheDocument();

    fireEvent.change(storeInput, {
      target: { value: 'My unsaved correction' },
    });
    queue = [makeEntry('new-flag', queue[0].flag), ...queue];
    await client.invalidateQueries({ queryKey: queryKeys.reviewFlags.all });
    expect(await screen.findByText('3 of 3')).toBeInTheDocument();
    expect(screen.getByLabelText(/Correct store/i)).toHaveValue(
      'My unsaved correction',
    );
    queue = queue.slice(1);
    await client.invalidateQueries({ queryKey: queryKeys.reviewFlags.all });
    expect(await screen.findByText('2 of 2')).toBeInTheDocument();

    storeInput.blur();
    fireEvent.keyDown(document.body, { key: 'c' });
    await waitFor(() =>
      expect(resolved).toEqual(['0193a1b2-0000-7000-8000-000000000912']),
    );
    for (const key of ['n', 'p', 'c']) {
      expect(fireEvent.keyDown(document.body, { key })).toBe(true);
    }
    expect(screen.getByText('2 of 2')).toBeInTheDocument();
    finishResolution();
    await waitFor(() => expect(screen.getByText('1 of 1')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('link', { name: 'Back to receipts' }));
    expect(
      screen.getByRole('heading', { name: 'Receipts page target' }),
    ).toBeInTheDocument();
  });

  it('moves on to the next flag after one is resolved', async () => {
    let queue: ReviewFlagEntry[] = ['first', 'second', 'third'].map((id) =>
      makeEntry(
        id,
        {
          id,
          receiptId: BASE_RECEIPT_SUMMARY.id,
          lineItemId: null,
          kind: 'low_confidence',
          detail: { field: 'store', confidence: 0.68 },
          resolvedAt: null,
          resolution: null,
          createdAt: '2026-11-02T16:05:31Z',
        },
        null,
      ),
    );
    const resolved: string[] = [];
    server.use(
      http.get('/api/v1/review-flags', () =>
        HttpResponse.json({
          items: queue,
          nextCursor: null,
          totalOpen: queue.length,
        }),
      ),
      http.post('/api/v1/review-flags/:flagId/resolve', ({ params }) => {
        resolved.push(String(params.flagId));
        queue = queue.filter((entry) => entry.flag.id !== params.flagId);
        return HttpResponse.json({
          ...mockReceipt,
          openFlagCount: queue.length,
        });
      }),
    );

    renderReviewPage(createAppQueryClient({ staleTime: 0 }));
    await screen.findByText('1 of 3');
    fireEvent.keyDown(document.body, { key: 'n' });
    fireEvent.keyDown(document.body, { key: 'c' });
    expect(await screen.findByText('2 of 2')).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: 'c' });
    expect(await screen.findByText('1 of 1')).toBeInTheDocument();
    expect(resolved).toEqual(['second', 'third']);
  });

  it('cannot resolve a flag twice while the queue is still refreshing', async () => {
    const entry = makeEntry(
      'first',
      {
        id: 'first',
        receiptId: BASE_RECEIPT_SUMMARY.id,
        lineItemId: null,
        kind: 'low_confidence',
        detail: { field: 'store', confidence: 0.68 },
        resolvedAt: null,
        resolution: null,
        createdAt: '2026-11-02T16:05:31Z',
      },
      null,
    );
    let resolves = 0;
    let finishRefresh = () => {};
    const refresh = new Promise<void>((resolve) => {
      finishRefresh = resolve;
    });
    server.use(
      http.get('/api/v1/review-flags', async () => {
        if (resolves > 0) await refresh;
        const items = resolves > 0 ? [] : [entry];
        return HttpResponse.json({
          items,
          nextCursor: null,
          totalOpen: items.length,
        });
      }),
      http.post('/api/v1/review-flags/:flagId/resolve', () => {
        resolves += 1;
        return HttpResponse.json(mockReceipt);
      }),
    );
    renderReviewPage(createAppQueryClient({ staleTime: 0 }));
    await screen.findByText('1 of 1');
    fireEvent.keyDown(document.body, { key: 'c' });
    await waitFor(() => expect(resolves).toBe(1));
    // Long enough for the answer to arrive; the queue is still on its way.
    await new Promise((resolve) => setTimeout(resolve, 100));
    fireEvent.keyDown(document.body, { key: 'c' });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(resolves).toBe(1);
    finishRefresh();
    expect(
      await screen.findByText('Review queue is clear'),
    ).toBeInTheDocument();
  });

  it('links a line without remembering a misread name', async () => {
    const flagId = '0193a1b2-0000-7000-8000-000000000921';
    let queue = [
      makeEntry(
        flagId,
        {
          id: flagId,
          receiptId: BASE_RECEIPT_SUMMARY.id,
          lineItemId: BASE_LINE_ITEM.id,
          kind: 'uncertain_match',
          detail: {
            reason: 'similar_name',
            candidates: [
              {
                productId: '0193a1b2-0000-7000-8000-000000000403',
                canonicalName: 'Ekmek 350 g',
                sizeValue: '350',
                sizeUnit: 'g',
                score: 0.78,
              },
            ],
          },
          resolvedAt: null,
          resolution: null,
          createdAt: '2026-11-02T16:05:31Z',
        },
        { ...BASE_LINE_ITEM, name: 'EKMFK', productCode: null },
      ),
    ];
    let submitted: unknown;
    server.use(
      http.get('/api/v1/review-flags', () =>
        HttpResponse.json({
          items: queue,
          nextCursor: null,
          totalOpen: queue.length,
        }),
      ),
      http.post('/api/v1/review-flags/:flagId/resolve', async ({ request }) => {
        submitted = await request.json();
        queue = [];
        return HttpResponse.json({ ...mockReceipt, openFlagCount: 0 });
      }),
    );

    renderReviewPage();

    const remember = await screen.findByLabelText(
      'Use this answer for the same text next time',
    );
    expect(remember).toBeChecked();
    expect(
      screen.getByText(/remembers this store item name for future receipts/),
    ).toBeVisible();

    fireEvent.click(remember);
    expect(
      screen.getByText(
        'Links "EKMFK" to existing product "Ekmek 350 g" for this receipt only.',
      ),
    ).toBeVisible();

    // A new product has no choice to make here.
    fireEvent.click(screen.getByLabelText(/None of these/i));
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(/Ekmek 350 g/i));
    fireEvent.click(screen.getByRole('button', { name: 'Use this product' }));

    await waitFor(() =>
      expect(submitted).toEqual({
        action: 'same_product',
        productId: '0193a1b2-0000-7000-8000-000000000403',
        rememberName: false,
      }),
    );
  });

  it('normalises decimal commas when correcting a flagged total', async () => {
    const submitted: Array<{ flagId: string; body: unknown }> = [];
    const entry = makeEntry(
      '0193a1b2-0000-7000-8000-000000000921',
      {
        id: '0193a1b2-0000-7000-8000-000000000921',
        receiptId: BASE_RECEIPT_SUMMARY.id,
        lineItemId: null,
        kind: 'low_confidence',
        detail: { field: 'total', confidence: 0.4 },
        resolvedAt: null,
        resolution: null,
        createdAt: '2026-11-02T16:05:31Z',
      },
      null,
    );

    server.use(
      http.get('/api/v1/review-flags', () =>
        HttpResponse.json({ items: [entry], nextCursor: null, totalOpen: 1 }),
      ),
      http.post(
        '/api/v1/review-flags/:flagId/resolve',
        async ({ request, params }) => {
          submitted.push({
            flagId: String(params.flagId),
            body: await request.json(),
          });
          return HttpResponse.json({ ...mockReceipt, openFlagCount: 0 });
        },
      ),
    );

    renderReviewPage();

    await waitFor(() => expect(screen.getByText('1 of 1')).toBeInTheDocument());
    const totalInput = screen.getByLabelText(/Correct total/i);
    expect(totalInput).toHaveAttribute('type', 'text');
    fireEvent.change(totalInput, { target: { value: '129,4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save correction' }));

    await waitFor(() => expect(submitted).toHaveLength(1));
    expect(submitted[0]).toEqual({
      flagId: '0193a1b2-0000-7000-8000-000000000921',
      body: { action: 'correct', total: '129.4' },
    });
  });

  it('shows the message for a malformed total instead of sending', async () => {
    let resolves = 0;
    const entry = makeEntry(
      '0193a1b2-0000-7000-8000-000000000922',
      {
        id: '0193a1b2-0000-7000-8000-000000000922',
        receiptId: BASE_RECEIPT_SUMMARY.id,
        lineItemId: null,
        kind: 'low_confidence',
        detail: { field: 'total', confidence: 0.4 },
        resolvedAt: null,
        resolution: null,
        createdAt: '2026-11-02T16:05:31Z',
      },
      null,
    );

    server.use(
      http.get('/api/v1/review-flags', () =>
        HttpResponse.json({ items: [entry], nextCursor: null, totalOpen: 1 }),
      ),
      http.post('/api/v1/review-flags/:flagId/resolve', () => {
        resolves += 1;
        return HttpResponse.json({ ...mockReceipt, openFlagCount: 0 });
      }),
    );

    renderReviewPage();

    await waitFor(() => expect(screen.getByText('1 of 1')).toBeInTheDocument());
    const totalInput = screen.getByLabelText(/Correct total/i);
    fireEvent.change(totalInput, { target: { value: '1.234,56' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save correction' }));

    expect(
      await screen.findByText(
        'enter a number with up to two decimal places, using . or , — such as 351.90',
      ),
    ).toBeInTheDocument();
    expect(resolves).toBe(0);
    expect(totalInput).toHaveValue('1.234,56');
  });

  it('validates line corrections, then sends them normalised', async () => {
    const submitted: Array<{ flagId: string; body: unknown }> = [];
    const entry = makeEntry('0193a1b2-0000-7000-8000-000000000923', {
      id: '0193a1b2-0000-7000-8000-000000000923',
      receiptId: BASE_RECEIPT_SUMMARY.id,
      lineItemId: BASE_LINE_ITEM.id,
      kind: 'line_math',
      detail: {
        quantity: '2',
        unitPrice: '15.00',
        lineTotal: '28.00',
        expectedTotal: '30.00',
      },
      resolvedAt: null,
      resolution: null,
      createdAt: '2026-11-02T16:05:31Z',
    });

    server.use(
      http.get('/api/v1/review-flags', () =>
        HttpResponse.json({ items: [entry], nextCursor: null, totalOpen: 1 }),
      ),
      http.post(
        '/api/v1/review-flags/:flagId/resolve',
        async ({ request, params }) => {
          submitted.push({
            flagId: String(params.flagId),
            body: await request.json(),
          });
          return HttpResponse.json({ ...mockReceipt, openFlagCount: 0 });
        },
      ),
    );

    renderReviewPage();

    await waitFor(() => expect(screen.getByText('1 of 1')).toBeInTheDocument());

    // A malformed line total is stopped before it is sent.
    fireEvent.change(screen.getByLabelText(/Line total/i), {
      target: { value: 'bad' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Save corrected line' }),
    );

    expect(
      await screen.findByText(
        'enter a number with up to two decimal places, using . or , — such as 351.90',
      ),
    ).toBeInTheDocument();
    expect(submitted).toHaveLength(0);

    // A non-positive quantity is stopped before it is sent.
    fireEvent.change(screen.getByLabelText(/Line total/i), {
      target: { value: '28.00' },
    });
    fireEvent.change(screen.getByLabelText(/Quantity/i), {
      target: { value: '-1' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Save corrected line' }),
    );

    expect(
      await screen.findByText(
        'must be positive with at most three decimal places',
      ),
    ).toBeInTheDocument();
    expect(submitted).toHaveLength(0);

    // Valid comma values are sent normalised.
    fireEvent.change(screen.getByLabelText(/Quantity/i), {
      target: { value: '2,5' },
    });
    fireEvent.change(screen.getByLabelText(/Unit price/i), {
      target: { value: '11,2' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Save corrected line' }),
    );

    await waitFor(() => expect(submitted).toHaveLength(1));
    expect(submitted[0].body).toMatchObject({
      action: 'correct',
      lineItem: {
        name: BASE_LINE_ITEM.name,
        quantity: '2.5',
        unitPrice: '11.2',
        lineTotal: '28.00',
      },
    });
  });

  it('offers the model suggestion in the flagged line context and applies accept and ignore', async () => {
    renderReviewPage();

    expect(
      await screen.findByText('Model suggestion for "EKMEK"'),
    ).toBeInTheDocument();
    expect(screen.getByText('Beyaz ekmek 500 g')).toBeInTheDocument();
    expect(screen.getByText('Suggested category: Bakery')).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Accept model suggestion for EKMEK',
      }),
    );

    await waitFor(() =>
      expect(
        screen.queryByText('Model suggestion for "EKMEK"'),
      ).not.toBeInTheDocument(),
    );

    // Resolve the flag itself to move to the next flagged line.
    fireEvent.click(screen.getByRole('button', { name: 'Use this product' }));

    expect(
      await screen.findByText('Model suggestion for "SUT 1LT TAM YAGLI"'),
    ).toBeInTheDocument();
    expect(screen.getByText('Tam yağlı süt 1 l')).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Ignore model suggestion for SUT 1LT TAM YAGLI',
      }),
    );

    await waitFor(() =>
      expect(
        screen.queryByText('Model suggestion for "SUT 1LT TAM YAGLI"'),
      ).not.toBeInTheDocument(),
    );
  });

  it('shows the conflict problem when deciding a suggestion fails', async () => {
    server.use(
      http.post(
        '/api/v1/receipts/:receiptId/suggestions/:suggestionId/accept',
        () =>
          HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Conflict',
              status: 409,
              detail: 'suggestion is no longer pending',
              requestId: '0193a1b2-0000-7000-8000-000000000095',
            },
            {
              status: 409,
              headers: { 'Content-Type': 'application/problem+json' },
            },
          ),
      ),
    );

    renderReviewPage();

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Accept model suggestion for EKMEK',
      }),
    );

    expect(
      await screen.findByText('suggestion is no longer pending'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Model suggestion for "EKMEK"'),
    ).toBeInTheDocument();
  });

  it('corrects a new store starting from the printed name it was saved under', async () => {
    const submitted: Array<{ flagId: string; body: unknown }> = [];
    const entry = makeEntry(
      '0193a1b2-0000-7000-8000-000000000924',
      {
        id: '0193a1b2-0000-7000-8000-000000000924',
        receiptId: BASE_RECEIPT_SUMMARY.id,
        lineItemId: null,
        kind: 'new_store',
        detail: {
          field: 'store',
          name: 'Migros Jet Şişli',
          storeId: '0193a1b2-0000-7000-8000-000000000012',
        },
        resolvedAt: null,
        resolution: null,
        createdAt: '2026-11-02T16:05:31Z',
      },
      null,
    );

    server.use(
      http.get('/api/v1/review-flags', () =>
        HttpResponse.json({ items: [entry], nextCursor: null, totalOpen: 1 }),
      ),
      http.post(
        '/api/v1/review-flags/:flagId/resolve',
        async ({ request, params }) => {
          submitted.push({
            flagId: String(params.flagId),
            body: await request.json(),
          });
          return HttpResponse.json({ ...mockReceipt, openFlagCount: 0 });
        },
      ),
    );

    renderReviewPage();

    await waitFor(() => expect(screen.getByText('1 of 1')).toBeInTheDocument());
    // The correction input starts from the name the receipt printed.
    const nameInput = screen.getByLabelText(/Correct store name/i);
    expect(nameInput).toHaveValue('Migros Jet Şişli');
    fireEvent.change(nameInput, { target: { value: 'Migros Jet' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save correction' }));

    await waitFor(() => expect(submitted).toHaveLength(1));
    expect(submitted[0]).toEqual({
      flagId: '0193a1b2-0000-7000-8000-000000000924',
      body: { action: 'correct', storeName: 'Migros Jet' },
    });
  });

  it('confirms a new store with the c keyboard shortcut', async () => {
    const submitted: Array<{ flagId: string; body: unknown }> = [];
    const entry = makeEntry(
      '0193a1b2-0000-7000-8000-000000000925',
      {
        id: '0193a1b2-0000-7000-8000-000000000925',
        receiptId: BASE_RECEIPT_SUMMARY.id,
        lineItemId: null,
        kind: 'new_store',
        detail: {
          field: 'store',
          name: 'Migros Jet Şişli',
          storeId: '0193a1b2-0000-7000-8000-000000000012',
        },
        resolvedAt: null,
        resolution: null,
        createdAt: '2026-11-02T16:05:31Z',
      },
      null,
    );

    server.use(
      http.get('/api/v1/review-flags', () =>
        HttpResponse.json({ items: [entry], nextCursor: null, totalOpen: 1 }),
      ),
      http.post(
        '/api/v1/review-flags/:flagId/resolve',
        async ({ request, params }) => {
          submitted.push({
            flagId: String(params.flagId),
            body: await request.json(),
          });
          return HttpResponse.json({ ...mockReceipt, openFlagCount: 0 });
        },
      ),
    );

    renderReviewPage();

    await waitFor(() => expect(screen.getByText('1 of 1')).toBeInTheDocument());
    fireEvent.keyDown(document.body, { key: 'c' });

    await waitFor(() => expect(submitted).toHaveLength(1));
    expect(submitted[0]).toEqual({
      flagId: '0193a1b2-0000-7000-8000-000000000925',
      body: { action: 'confirm' },
    });
  });

  it('falls back to the receipt store name when the new-store flag carries none', async () => {
    const entry = makeEntry(
      '0193a1b2-0000-7000-8000-000000000926',
      {
        id: '0193a1b2-0000-7000-8000-000000000926',
        receiptId: BASE_RECEIPT_SUMMARY.id,
        lineItemId: null,
        kind: 'new_store',
        detail: {
          field: 'store',
          name: '',
          storeId: '0193a1b2-0000-7000-8000-000000000012',
        },
        resolvedAt: null,
        resolution: null,
        createdAt: '2026-11-02T16:05:31Z',
      },
      null,
    );

    server.use(
      http.get('/api/v1/review-flags', () =>
        HttpResponse.json({ items: [entry], nextCursor: null, totalOpen: 1 }),
      ),
    );

    renderReviewPage();

    await waitFor(() => expect(screen.getByText('1 of 1')).toBeInTheDocument());
    expect(screen.getByLabelText(/Correct store name/i)).toHaveValue(
      'Example Market',
    );
  });

  it('shows what is needed to answer without opening anything', async () => {
    renderQueue([
      makeEntry(
        'math',
        makeFlag('line_math', {
          quantity: '2',
          unitPrice: '15.00',
          lineTotal: '28.00',
          expectedTotal: '30.00',
        }),
        {
          ...BASE_LINE_ITEM,
          rawName: 'EKMEK 350',
          name: 'Ekmek 350 g',
          quantity: '2',
          quantityUnit: 'AD',
          unitPrice: '15.00',
          productCode: '8690001234',
        },
      ),
    ]);

    expect(
      await screen.findByRole('heading', { name: 'Is this line total right?' }),
    ).toBeInTheDocument();
    const context = screen.getByRole('group', { name: 'About this receipt' });
    expect(context).toHaveTextContent('Example Market');
    expect(context).toHaveTextContent('Needs review');
    const line = screen.getByRole('group', { name: 'Printed on the receipt' });
    expect(line).toHaveTextContent('EKMEK 350');
    expect(line).toHaveTextContent('Saved as Ekmek 350 g');
    expect(line).toHaveTextContent('2 AD');
    expect(line).toHaveTextContent('Code 8690001234');
    expect(line.closest('details')).toBeNull();
    expect(context.closest('details')).toBeNull();
  });

  it('fills only the button that fits what was typed', async () => {
    renderQueue([
      makeEntry(
        'store',
        makeFlag('low_confidence', { field: 'store', confidence: 0.6 }),
        null,
      ),
    ]);
    const confirm = await screen.findByRole('button', {
      name: 'Confirm as extracted',
    });
    const save = screen.getByRole('button', { name: 'Save correction' });
    expect(confirm).toHaveClass('bg-accent');
    expect(save).not.toHaveClass('bg-accent');
    fireEvent.change(screen.getByLabelText('Correct store'), {
      target: { value: 'Corner Shop' },
    });
    expect(confirm).not.toHaveClass('bg-accent');
    expect(save).toHaveClass('bg-accent');
  });

  it('lists the lines of a total mismatch, each opening its own editing', async () => {
    renderQueue([
      makeEntry(
        'sum',
        makeFlag('sum_mismatch', {
          lineSum: '125.00',
          total: '129.40',
          difference: '4.40',
        }),
        null,
      ),
    ]);
    const lines = await screen.findByRole('list', { name: 'Lines' });
    const links = within(lines).getAllByRole('link');
    expect(links).toHaveLength(mockReceipt.lineItems.length);
    expect(links[0]).toHaveTextContent(mockReceipt.lineItems[0].name);
    expect(links[0]).toHaveAttribute(
      'href',
      `/receipts/${BASE_RECEIPT_SUMMARY.id}?line=${mockReceipt.lineItems[0].id}`,
    );
  });

  it('puts both receipts of a possible duplicate beside each other', async () => {
    const otherId = '0193a1b2-0000-7000-8000-000000000199';
    server.use(
      http.get(`/api/v1/receipts/${otherId}`, () =>
        HttpResponse.json({
          ...mockReceipt,
          id: otherId,
          store: { id: 'other-store', name: 'Other Market' },
          purchasedOn: '2026-10-30',
          total: '77.00',
        }),
      ),
    );
    renderQueue([
      makeEntry(
        'duplicate',
        makeFlag('possible_duplicate', { otherReceiptId: otherId }),
        null,
      ),
    ]);
    const other = await screen.findByRole('region', {
      name: 'The other receipt',
    });
    await waitFor(() => expect(other).toHaveTextContent('Other Market'));
    expect(other).toHaveTextContent('Oct 30, 2026');
    expect(other).toHaveTextContent('77.00');
    expect(within(other).getByRole('img')).toBeInTheDocument();
    const current = screen.getByRole('region', { name: 'This receipt' });
    expect(current).toHaveTextContent('Example Market');
    expect(await within(current).findByRole('img')).toBeInTheDocument();
    expect(
      within(current).getByRole('link', { name: 'Open this receipt' }),
    ).toHaveAttribute('href', `/receipts/${BASE_RECEIPT_SUMMARY.id}`);
  });
});
