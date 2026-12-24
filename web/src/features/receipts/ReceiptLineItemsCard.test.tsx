import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createAppQueryClient } from '../../api/query-client';
import { QueryProvider } from '../../api/QueryProvider';
import { mockReceipt, resetMockAuth } from '../../mocks/data';
import { server } from '../../mocks/server';
import { ReceiptLineItemsCard } from './ReceiptLineItemsCard';

function renderLineItemsCard(receipt = mockReceipt) {
  const client = createAppQueryClient({ staleTime: 0 });
  return render(
    <MemoryRouter>
      <QueryProvider client={client}>
        <ReceiptLineItemsCard receipt={receipt} />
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

describe('ReceiptLineItemsCard', () => {
  it('shows match state, printed details, and the edit action on the line itself', async () => {
    const item = mockReceipt.lineItems[0];
    const linked = {
      ...item,
      id: mockReceipt.lineItems[2].id,
      name: 'Plain ayran',
      rawName: 'Plain ayran',
      productCode: null,
    };
    const unmatched = {
      ...linked,
      id: mockReceipt.lineItems[3].id,
      name: 'Olive oil',
      rawName: 'Olive oil',
      product: null,
      matchStatus: 'unmatched' as const,
    };
    renderLineItemsCard({
      ...mockReceipt,
      flags: [],
      lineItems: [item, linked, unmatched],
    });

    const row = screen.getByRole('button', { name: 'Edit Ayran 1 l' });
    expect(within(row).getByText('Matched')).toBeVisible();
    expect(within(row).getByText('Code: 004512')).toBeVisible();
    expect(within(row).getByText('Printed as “AYRAN 1LT”')).toBeVisible();
    expect(within(row).getByText('Edit')).toBeVisible();
    const linkedRow = within(
      screen.getByRole('button', { name: 'Edit Plain ayran' }),
    );
    expect(linkedRow.getByText('Product: Ayran 1 l')).toBeVisible();
    expect(linkedRow.queryByText(/Printed as/)).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('button', { name: 'Edit Olive oil' })).getByText(
        'Unmatched',
      ),
    ).toBeVisible();

    fireEvent.click(within(row).getByText('Edit'));
    const sheet = await screen.findByRole('dialog', { name: 'Edit item' });
    expect(within(sheet).getByLabelText('Name')).toHaveValue(item.name);
  });

  it('sends normalised comma values when adding a line', async () => {
    const created: unknown[] = [];

    server.use(
      http.post(
        '/api/v1/receipts/:receiptId/line-items',
        async ({ request }) => {
          created.push(await request.json());
          return HttpResponse.json(mockReceipt, { status: 201 });
        },
      ),
    );

    renderLineItemsCard();

    fireEvent.click(screen.getByRole('button', { name: 'Add a line' }));
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'Olive oil' },
    });
    fireEvent.change(screen.getByLabelText(/Quantity/i), {
      target: { value: '2,5' },
    });
    fireEvent.change(screen.getByLabelText('Price each'), {
      target: { value: '5,5' },
    });
    fireEvent.change(screen.getByLabelText('Total'), {
      target: { value: '13,75' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add line' }));

    await waitFor(() => expect(created).toHaveLength(1));
    expect(created[0]).toMatchObject({
      name: 'Olive oil',
      quantity: '2.5',
      unitPrice: '5.5',
      lineTotal: '13.75',
    });
  });

  it('shows the field message instead of sending a malformed total', async () => {
    const created: unknown[] = [];

    server.use(
      http.post(
        '/api/v1/receipts/:receiptId/line-items',
        async ({ request }) => {
          created.push(await request.json());
          return HttpResponse.json(mockReceipt, { status: 201 });
        },
      ),
    );

    renderLineItemsCard();

    fireEvent.click(screen.getByRole('button', { name: 'Add a line' }));
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'Olive oil' },
    });
    fireEvent.change(screen.getByLabelText('Total'), {
      target: { value: '1.234,56' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add line' }));

    expect(
      await screen.findByText(
        'enter a number with up to two decimal places, using . or , — such as 351.90',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Check the highlighted fields.'),
    ).toBeInTheDocument();
    expect(created).toHaveLength(0);
    expect(screen.getByLabelText('Total')).toHaveValue('1.234,56');
  });

  it('rejects a blank line total and a non-positive quantity', async () => {
    const created: unknown[] = [];

    server.use(
      http.post(
        '/api/v1/receipts/:receiptId/line-items',
        async ({ request }) => {
          created.push(await request.json());
          return HttpResponse.json(mockReceipt, { status: 201 });
        },
      ),
    );

    renderLineItemsCard();

    fireEvent.click(screen.getByRole('button', { name: 'Add a line' }));
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'Olive oil' },
    });
    // Spaces pass the browser's required check but still carry no number.
    fireEvent.change(screen.getByLabelText('Total'), {
      target: { value: '   ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add line' }));

    expect(
      await screen.findByText(
        'enter a number with up to two decimal places, using . or , — such as 351.90',
      ),
    ).toBeInTheDocument();
    expect(created).toHaveLength(0);

    fireEvent.change(screen.getByLabelText(/Quantity/i), {
      target: { value: '-2' },
    });
    fireEvent.change(screen.getByLabelText('Total'), {
      target: { value: '13.75' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add line' }));

    expect(
      await screen.findByText(
        'must be positive with at most three decimal places',
      ),
    ).toBeInTheDocument();
    expect(created).toHaveLength(0);
    expect(screen.getByLabelText(/Quantity/i)).toHaveValue('-2');
  });

  it('sends normalised comma values when editing a line', async () => {
    const updated: unknown[] = [];

    server.use(
      http.put(
        '/api/v1/receipts/:receiptId/line-items/:lineItemId',
        async ({ request }) => {
          updated.push(await request.json());
          return HttpResponse.json(mockReceipt);
        },
      ),
    );

    renderLineItemsCard();

    fireEvent.click(screen.getByRole('button', { name: 'Edit Ayran 1 l' }));
    fireEvent.change(screen.getByLabelText('Total'), {
      target: { value: '84,5' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(updated).toHaveLength(1));
    expect(updated[0]).toMatchObject({ lineTotal: '84.5' });
  });

  it('renders quantities without trailing zeros and prefills the editor the same way', () => {
    const lineItem = {
      ...mockReceipt.lineItems[0],
      quantity: '2.000',
      quantityUnit: 'ad',
    };
    const client = createAppQueryClient({ staleTime: 0 });
    render(
      <MemoryRouter>
        <QueryProvider client={client}>
          <ReceiptLineItemsCard
            receipt={{ ...mockReceipt, lineItems: [lineItem] }}
          />
        </QueryProvider>
      </MemoryRouter>,
    );

    expect(screen.getByText('2 pieces')).toBeInTheDocument();
    expect(screen.queryByText(/Qty: 2\.000/)).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: `Edit ${lineItem.name}` }),
    );
    expect(screen.getByLabelText(/Quantity/i)).toHaveValue('2');
  });
});
