// Supabase Connection Configuration
// Fill in ONLY the last three values below (URL, publishable key, admin email).
// SUPABASE_PUBLISHABLE_KEY is the key that starts with sb_publishable_ (Supabase: Settings > API Keys).
// Keep this file untouched when updating other app files.

export const SUPABASE_CDN_URL = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm';
export const SUPABASE_URL = 'https://vgajgvihoouqcsgejcsw.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_bAkjyiNhC3eCwlZsE10rqw_xjWw72CX';
export const ADMIN_EMAIL = 'ahmadthesecretary@gmail.com';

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
