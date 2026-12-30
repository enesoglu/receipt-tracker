import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import type { User } from './auth';
import { createAppQueryClient } from './query-client';
import { queryKeys } from './query-keys';

export interface QueryProviderProps {
  children: ReactNode;
  onUnauthorized?: () => void;
  client?: QueryClient;
}

interface ManagedClient {
  client: QueryClient;
  setOnUnauthorized: (handler: (() => void) | undefined) => void;
}

function createManagedClient(): ManagedClient {
  let handler: (() => void) | undefined;
  const client = createAppQueryClient({
    onUnauthorized: () => handler?.(),
  });
  return {
    client,
    setOnUnauthorized: (next) => {
      handler = next;
    },
  };
}

/**
 * The query client plus the verified user whose data it may cache. The
 * reset key changes only when a different verified user takes over a
 * client that already served one, so that switch remounts the subtree.
 */
interface Session {
  client: QueryClient;
  setOnUnauthorized: ((handler: (() => void) | undefined) => void) | undefined;
  /** The verified user id whose data this client may cache; null before one is known. */
  ownerId: string | null;
  /** Increments on every account switch, remounting everything below with fresh state. */
  resetKey: number;
}

/** A session over a caller-provided client; its 401 handling stays with the caller. */
function createProvidedSession(client: QueryClient): Session {
  return { client, setOnUnauthorized: undefined, ownerId: null, resetKey: 0 };
}

/** A session over a provider-managed client whose 401s it wires itself. */
function createManagedSession(): Session {
  const managed = createManagedClient();
  return { ...managed, ownerId: null, resetKey: 0 };
}

/**
 * The verified user id held in the client's cache. Watching the cache
 * rather than only the components below lets the provider learn that
 * another tab switched accounts before any of them renders the new
 * user over the old account's cached data.
 */
function useVerifiedUserId(client: QueryClient): string | null {
  const getUserId = useCallback(() => {
    const me = client.getQueryData<User | null>(queryKeys.me);
    return me ? me.id : null;
  }, [client]);
  const subscribe = useCallback(
    (onChange: () => void) => client.getQueryCache().subscribe(onChange),
    [client],
  );
  return useSyncExternalStore(subscribe, getUserId);
}

/** Provides TanStack Query state and centralizes 401 redirection handling. */
export function QueryProvider({
  children,
  onUnauthorized,
  client,
}: QueryProviderProps) {
  const [session, setSession] = useState<Session>(() =>
    client ? createProvidedSession(client) : createManagedSession(),
  );
  const verifiedUserId = useVerifiedUserId(session.client);

  // The first verified user adopts the client as it is. A different
  // verified user later — another tab signed in without this one
  // logging out — would render the previous account's cached data,
  // because the query keys carry no account. That switch swaps in a
  // fresh client seeded with the new user and remounts the subtree.
  // Adjusting the session during render rather than in an effect keeps
  // the frame where one account's shell renders over the other
  // account's cached receipts from ever committing.
  if (verifiedUserId !== null && verifiedUserId !== session.ownerId) {
    if (session.ownerId === null) {
      setSession({ ...session, ownerId: verifiedUserId });
    } else {
      const managed = createManagedClient();
      managed.client.setQueryData(
        queryKeys.me,
        session.client.getQueryData<User | null>(queryKeys.me),
      );
      setSession({
        ...managed,
        ownerId: verifiedUserId,
        resetKey: session.resetKey + 1,
      });
    }
  }

  // The session this effect arms can be replaced while its client still
  // has requests in flight; those requests can settle with the old
  // account's 401 after the switch, and must not redirect whoever is
  // signed in on the client that took over. Disarming the handler on
  // every teardown closes that window.
  useEffect(() => {
    session.setOnUnauthorized?.(onUnauthorized);
    return () => {
      session.setOnUnauthorized?.(undefined);
    };
  }, [session, onUnauthorized]);

  const replacedClientRef = useRef<QueryClient | null>(null);
  useEffect(() => {
    const replaced = replacedClientRef.current;
    replacedClientRef.current = session.client;
    // The client an account switch replaced still holds the previous
    // account's cache until every query's garbage collection runs out,
    // and its in-flight fetches keep running to cache answers nobody
    // reads. Clearing it releases the data and cancels those fetches at
    // once. The ref, not the effect's cleanup, holds the replaced client
    // so React StrictMode's simulated unmount cannot clear the client
    // that is still active.
    if (replaced !== null && replaced !== session.client) {
      replaced.clear();
    }
  }, [session.client]);

  return (
    <QueryClientProvider client={session.client}>
      <Fragment key={session.resetKey}>{children}</Fragment>
    </QueryClientProvider>
  );
}
