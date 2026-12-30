import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from './client';
import { queryKeys } from './query-keys';
import { createAppQueryClient } from './query-client';
import { QueryProvider } from './QueryProvider';

function makeProblemError(status: number, title = 'Error') {
  return new ApiError({
    type: `https://example.com/problems/${status}`,
    title,
    status,
  });
}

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

describe('QueryProvider and createAppQueryClient', () => {
  it('clears cached user and triggers onUnauthorized on 401 query error', async () => {
    const onUnauthorized = vi.fn();
    const client = createAppQueryClient({ onUnauthorized, staleTime: 0 });
    client.setQueryData(queryKeys.me, {
      id: 'u1',
      email: 'ada@example.com',
      name: 'Ada',
      isAdmin: false,
    });

    function Probe() {
      const query = useQuery({
        queryKey: ['probe-401'],
        queryFn: () => Promise.reject(makeProblemError(401, 'Unauthorized')),
      });
      return <span>{query.status}</span>;
    }

    render(
      <QueryProvider client={client}>
        <Probe />
      </QueryProvider>,
    );

    await waitFor(() => expect(onUnauthorized).toHaveBeenCalledTimes(1));
    expect(client.getQueryData(queryKeys.me)).toBeNull();
  });

  it('triggers onUnauthorized on 401 mutation error', async () => {
    const onUnauthorized = vi.fn();
    const client = createAppQueryClient({ onUnauthorized });

    function Probe() {
      const mutation = useMutation({
        mutationFn: () => Promise.reject(makeProblemError(401, 'Unauthorized')),
      });
      return (
        <button
          type="button"
          onClick={() => {
            mutation.mutate();
          }}
        >
          Trigger
        </button>
      );
    }

    render(
      <QueryProvider client={client}>
        <Probe />
      </QueryProvider>,
    );

    await act(async () => {
      screen.getByRole('button', { name: 'Trigger' }).click();
    });

    await waitFor(() => expect(onUnauthorized).toHaveBeenCalledTimes(1));
  });

  it('does not retry 4xx errors', async () => {
    const queryFn = vi.fn(() =>
      Promise.reject(makeProblemError(404, 'Not found')),
    );
    const client = createAppQueryClient({ staleTime: 0 });

    function Probe() {
      const query = useQuery({
        queryKey: ['probe-404'],
        queryFn,
      });
      return <span>{query.isError ? 'failed' : 'loading'}</span>;
    }

    render(
      <QueryProvider client={client}>
        <Probe />
      </QueryProvider>,
    );

    await waitFor(() => expect(screen.getByText('failed')).toBeInTheDocument());
    expect(queryFn).toHaveBeenCalledTimes(1);
  });

  it('ignores a 401 that settles on the client an account switch replaced', async () => {
    const onUnauthorized = vi.fn();
    const clients: QueryClient[] = [];
    let rejectSave: ((error: unknown) => void) | undefined;

    function Probe() {
      const client = useQueryClient();
      if (!clients.includes(client)) clients.push(client);
      const save = useMutation({
        mutationFn: () =>
          new Promise((_resolve, reject) => {
            rejectSave = reject;
          }),
      });
      return (
        <button
          type="button"
          onClick={() => {
            save.mutate();
          }}
        >
          Save
        </button>
      );
    }

    render(
      <QueryProvider onUnauthorized={onUnauthorized}>
        <Probe />
      </QueryProvider>,
    );

    // The first client serves A, and A starts a save that stays in flight.
    const firstClient = clients[0];
    await act(async () => {
      firstClient.setQueryData(queryKeys.me, userA);
    });
    await act(async () => {
      screen.getByRole('button', { name: 'Save' }).click();
    });

    // Another tab signs in as B, so the provider swaps in a fresh client.
    await act(async () => {
      firstClient.setQueryData(queryKeys.me, userB);
    });
    expect(clients[clients.length - 1]).not.toBe(firstClient);

    // A's save settles with 401 on the abandoned client after the
    // switch; B is signed in, so nothing may redirect to /login.
    await act(async () => {
      rejectSave?.(makeProblemError(401, 'Unauthorized'));
    });

    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('clears the cache of the client an account switch replaced', async () => {
    const clients: QueryClient[] = [];

    function Probe() {
      const client = useQueryClient();
      if (!clients.includes(client)) clients.push(client);
      return null;
    }

    render(
      <QueryProvider>
        <Probe />
      </QueryProvider>,
    );

    // The first client serves A and caches A's receipts.
    const firstClient = clients[0];
    await act(async () => {
      firstClient.setQueryData(queryKeys.me, userA);
      firstClient.setQueryData(queryKeys.receipts.list(), {
        items: [],
        nextCursor: null,
      });
    });

    // Another tab signs in as B, so the provider swaps in a fresh client.
    await act(async () => {
      firstClient.setQueryData(queryKeys.me, userB);
    });
    expect(clients[clients.length - 1]).not.toBe(firstClient);

    // A's cached data leaves the replaced client at once instead of
    // staying until each query's garbage collection expires.
    expect(firstClient.getQueryData(queryKeys.me)).toBeUndefined();
    expect(firstClient.getQueryData(queryKeys.receipts.list())).toBeUndefined();
    expect(firstClient.getQueryCache().getAll()).toHaveLength(0);
  });
});
