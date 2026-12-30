/**
 * Typed access to Vite env vars.
 *
 * Mirrors the Flutter `--dart-define=SUPABASE_URL/SUPABASE_ANON_KEY` contract
 * (see `lib/app/supabase_init.dart`), but through Vite's `import.meta.env`.
 */
function required(name: keyof ImportMetaEnv, value: string | undefined): string {
  if (!value || value.trim().length === 0) {
    throw new Error(
      `Missing required environment variable "${name}". ` +
        'Copy `.env.example` to `.env` and fill in your Supabase project values.',
    );
  }
  return value;
}

export const env = {
  supabaseUrl: required('VITE_SUPABASE_URL', import.meta.env.VITE_SUPABASE_URL),
  supabaseAnonKey: required(
    'VITE_SUPABASE_ANON_KEY',
    import.meta.env.VITE_SUPABASE_ANON_KEY,
  ),
} as const;
