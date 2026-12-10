// Supabase Connection Configuration
// Fill in ONLY the three values below with your own Supabase project details.
// Keep this file untouched when updating other app files.

export const SUPABASE_CDN_URL = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.2/+esm';
export const SUPABASE_URL = 'https://YOUR-PROJECT-REF.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'YOUR-SUPABASE-PUBLISHABLE-ANON-KEY';
export const ADMIN_EMAIL = 'your-admin-email@gmail.com';

export function isSupabaseConfigured() {
  return (
    Boolean(SUPABASE_URL) &&
    !SUPABASE_URL.includes('YOUR-PROJECT-REF') &&
    Boolean(SUPABASE_PUBLISHABLE_KEY) &&
    !SUPABASE_PUBLISHABLE_KEY.includes('YOUR-SUPABASE')
  );
}

export let supabase = null;

if (isSupabaseConfigured()) {
  try {
    const { createClient } = await import(SUPABASE_CDN_URL);
    supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    });
  } catch (err) {
    console.warn('Could not load Supabase client library:', err);
  }
}
