import { QueryClient } from '@tanstack/react-query';

/**
 * React Query defaults.
 *
 * The Flutter app re-fetches on every `ref.invalidate(...)` and has no realtime
 * channel (project_docs.md §10 #3), so we keep a modest `staleTime` and rely on
 * explicit invalidation after mutations rather than aggressive refetching.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
    mutations: {
      retry: 0,
    },
  },
});
