import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, api } from '../api/client';
import { queryKeys } from '../api/query-keys';
import { createAppQueryClient } from '../api/query-client';
import { AppRouterContent } from './AppRouterContent';

function makeProblem(status: number, title: string, detail?: string) {
  return new ApiError({
    type: `https://example.com/problems/${status}`,
    title,
    status,
    detail,
  });
}

function mockAuthenticatedApi() {
  return vi.spyOn(api, 'GET').mockImplementation((path) => {
    if (path === '/me') {
      return Promise.resolve({
        data: {
          id: '0193a1b2-0000-7000-8000-000000000001',
          email: 'ada@example.com',
          name: 'Ada Example',
          isAdmin: true,
        },
        response: new Response(null, { status: 200 }),
      }) as never;
    }
    if (path === '/review-flags') {
      return Promise.resolve({
        data: { items: [], nextCursor: null, totalOpen: 2 },
        response: new Response(null, { status: 200 }),
      }) as never;
    }
    if (path === '/usage') {
      return Promise.resolve({
        data: {
          provider: 'azure',
          period: '2026-11',
          pagesUsed: 12,
          pagesLimit: 500,
        },
        response: new Response(null, { status: 200 }),
      }) as never;
    }
    if (path === '/settings') {
      return Promise.resolve({
        data: {
          defaultCurrency: 'TRY',
          defaultReceiptTitle: 'Home shopping',
        },
        response: new Response(null, { status: 200 }),
      }) as never;
    }
    if (path === '/storage') {
      return Promise.resolve({
        data: {
          backend: 'drive',
          drive: 'ok',
          lastError: null,
          canManage: true,
          backup: {
            destination: 'drive',
            lastSuccessAt: '2026-11-13T03:15:42Z',
            lastError: null,
          },
        },
        response: new Response(null, { status: 200 }),
      }) as never;
    }
    if (path === '/receipts') {
      return Promise.resolve({
        data: { items: [], nextCursor: null },
        response: new Response(null, { status: 200 }),
      }) as never;
    }
    if (path === '/stores') {
      return Promise.resolve({
        data: { items: [], nextCursor: null },
        response: new Response(null, { status: 200 }),
      }) as never;
    }
    if (path === '/products') {
      return Promise.resolve({
        data: { items: [], nextCursor: null },
        response: new Response(null, { status: 200 }),
      }) as never;
    }
    if (path === '/categories') {
      return Promise.resolve({
        data: { items: [], nextCursor: null },
        response: new Response(null, { status: 200 }),
      }) as never;
    }
    if (path === '/reports/monthly-spending') {
      return Promise.resolve({
        data: {
          from: '2025-12',
          to: '2026-11',
          months: [],
          excludedReceipts: 0,
        },
        response: new Response(null, { status: 200 }),
      }) as never;
    }
    if (path === '/reports/month-breakdown') {
      return Promise.resolve({
        data: {
          month: '2026-11',
          groupBy: 'category',
          currencies: [],
          excludedReceipts: 0,
        },
        response: new Response(null, { status: 200 }),
      }) as never;
    }
    return Promise.reject(makeProblem(404, 'Not found')) as never;
  });
}

describe('App routing and authentication gate', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('redirects signed-out users to SignInPage on 401', async () => {
    vi.spyOn(api, 'GET').mockRejectedValue(
      makeProblem(401, 'Unauthorized', 'Sign in required'),
    );

    const client = createAppQueryClient({ staleTime: 0 });
    render(
      <MemoryRouter initialEntries={['/receipts']}>
        <AppRouterContent queryClient={client} />
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: 'receipt' }),
      ).toBeInTheDocument(),
    );
    expect(
      screen.getByRole('link', { name: 'Sign in with Google' }),
    ).toHaveAttribute('href', '/auth/google/login');
  });

  it('shows access is closed when /me returns 403', async () => {
    vi.spyOn(api, 'GET').mockRejectedValue(
      makeProblem(403, 'Forbidden', 'Access is closed'),
    );

    const client = createAppQueryClient({ staleTime: 0 });
    render(
      <MemoryRouter initialEntries={['/receipts']}>
        <AppRouterContent queryClient={client} />
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('Access is closed'),
    );
  });

  it.each([
    ['/receipts', 'Receipts'],
    ['/upload', 'Add receipts'],
    ['/review', 'Review queue'],
    ['/products', 'Products'],
    ['/spending', 'Spending'],
    ['/stores', 'Stores'],
    ['/categories', 'Categories'],
    ['/settings', 'Settings'],
  ])('renders %s for signed-in users', async (route, expectedHeading) => {
    mockAuthenticatedApi();
    const client = createAppQueryClient({ staleTime: 0 });

    render(
      <MemoryRouter initialEntries={[route]}>
        <AppRouterContent queryClient={client} />
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(
        screen.getByRole('heading', { level: 1, name: expectedHeading }),
      ).toBeInTheDocument(),
    );
  });

  it("drops the previous account's cached receipts when /me changes to another user", async () => {
    const userA = {
      id: '0193a1b2-0000-7000-8000-000000000001',
      email: 'ada@example.com',
      name: 'Ada Example',
      isAdmin: true,
    };
    const userB = {
      id: '0193a1b2-0000-7000-8000-000000000002',
      email: 'bruce@example.com',
      name: 'Bruce Example',
      isAdmin: false,
    };
    const receiptOfA = {
      id: '0193a1b2-0000-7000-8000-0000000000a1',
      title: 'Alpha Mart',
      store: {
        id: '0193a1b2-0000-7000-8000-0000000000b1',
        name: 'Alpha Mart',
      },
      purchasedOn: '2026-12-05',
      currency: 'TRY',
      total: '120.00',
      status: 'ready',
      failureReason: null,
      source: 'web',
      openFlagCount: 0,
      createdAt: '2026-12-05T10:00:00Z',
    };
    let meCalls = 0;
    let receiptCalls = 0;
    vi.spyOn(api, 'GET').mockImplementation((path) => {
      if (path === '/me') {
        meCalls += 1;
        return Promise.resolve({
          data: meCalls === 1 ? userA : userB,
          response: new Response(null, { status: 200 }),
        }) as never;
      }
      if (path === '/receipts') {
        receiptCalls += 1;
        // A's list answers once; B's request never settles, so after the
        // account switch only cached data could put A's receipt on screen.
        if (receiptCalls > 1) return new Promise(() => {}) as never;
        return Promise.resolve({
          data: { items: [receiptOfA], nextCursor: null },
          response: new Response(null, { status: 200 }),
        }) as never;
      }
      if (path === '/review-flags') {
        return Promise.resolve({
          data: { items: [], nextCursor: null, totalOpen: 0 },
          response: new Response(null, { status: 200 }),
        }) as never;
      }
      if (path === '/stores') {
        return Promise.resolve({
          data: { items: [], nextCursor: null },
          response: new Response(null, { status: 200 }),
        }) as never;
      }
      if (path === '/reports/monthly-spending') {
        return Promise.resolve({
          data: {
            from: '2026-12',
            to: '2026-12',
            months: [],
            excludedReceipts: 0,
          },
          response: new Response(null, { status: 200 }),
        }) as never;
      }
      return Promise.reject(makeProblem(404, 'Not found')) as never;
    });

    // A's list never goes stale, so nothing but the account switch can
    // decide whether it is shown again.
    const client = createAppQueryClient({ staleTime: Infinity });
    render(
      <MemoryRouter initialEntries={['/receipts']}>
        <AppRouterContent queryClient={client} />
      </MemoryRouter>,
    );

    // A's tab shows A's account and A's cached receipt.
    await waitFor(() =>
      expect(screen.getByText('Alpha Mart')).toBeInTheDocument(),
    );
    expect(screen.getByText('ada@example.com')).toBeInTheDocument();

    // B signs in through another tab; this tab's /me refresh returns B.
    await act(async () => {
      await client.refetchQueries({ queryKey: queryKeys.me });
    });

    // B's shell renders while B's receipt request is still pending, and
    // none of A's cached receipts remains on screen.
    await waitFor(() =>
      expect(screen.getByText('bruce@example.com')).toBeInTheDocument(),
    );
    expect(screen.queryByText('Alpha Mart')).not.toBeInTheDocument();
    expect(screen.getByText('Loading receipts...')).toBeInTheDocument();
  });

  it('renders /dev/ui in development without requiring authentication', () => {
    const getSpy = vi.spyOn(api, 'GET');
    const client = createAppQueryClient({ staleTime: 0 });

    render(
      <MemoryRouter initialEntries={['/dev/ui']}>
        <AppRouterContent queryClient={client} />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole('heading', { level: 1, name: 'UI Primitives' }),
    ).toBeInTheDocument();
    expect(getSpy).not.toHaveBeenCalled();
  });
});
