import { fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createAppQueryClient } from '../../api/query-client';
import { QueryProvider } from '../../api/QueryProvider';
import type { Receipt } from '../../api/receipts';
import { mockReceipt, resetMockAuth } from '../../mocks/data';
import { server } from '../../mocks/server';
import { ReceiptDetailContent } from './ReceiptDetailContent';
import { chainReceipt } from './e-archive-fixture';

function renderDetail(receipt: Receipt) {
  const client = createAppQueryClient({ staleTime: 0 });
  return render(
    <MemoryRouter>
      <QueryProvider client={client}>
        <ReceiptDetailContent
          receipt={receipt}
          editing={false}
          saved={false}
          onEdit={() => {}}
          onCancel={() => {}}
          onSave={() => {}}
          isRefreshing={false}
          onRefresh={() => {}}
        />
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

describe('e-archive panel in receipt detail', () => {
  it('opens the e-archive panel with the invoice details', async () => {
    server.use(
      http.get('/api/v1/receipts/:receiptId', () =>
        HttpResponse.json(chainReceipt),
      ),
    );

    renderDetail(chainReceipt);

    const details = screen.getByText('Invoice details');
    fireEvent.click(details);
    const panel = await screen.findByRole('heading', { name: 'BİM e-archive' });
    expect(details.closest('details')).toContainElement(panel);
    expect(
      screen.getByRole('link', { name: 'Open arsiv.bim.com.tr' }),
    ).toBeInTheDocument();
  });

  it('renders no panel for the default chainless receipt', () => {
    server.use(
      http.get('/api/v1/receipts/:receiptId', () =>
        HttpResponse.json(mockReceipt),
      ),
    );

    renderDetail(mockReceipt);

    expect(
      screen.queryByRole('heading', { name: /e-archive$/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /^Open / }),
    ).not.toBeInTheDocument();
  });
});
