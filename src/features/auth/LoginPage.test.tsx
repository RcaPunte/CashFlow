import { describe, expect, it } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '@/lib/queryClient';
import { AuthProvider } from './AuthProvider';
import LoginPage from './LoginPage';

/**
 * Smoke test (project_docs.md §8). Also proves the Supabase env wiring resolves —
 * `lib/env.ts` throws when `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` are absent.
 */
describe('LoginPage', () => {
  it('renders an empty sign-in form and never pre-fills the demo credentials', async () => {
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <AuthProvider>
            <LoginPage />
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    // Let AuthProvider's initial `getSession()` settle inside act().
    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByLabelText(/email/i)).toHaveValue('');
    expect(screen.getByLabelText(/password/i)).toHaveValue('');
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /create account/i })).toBeInTheDocument();
  });
});
