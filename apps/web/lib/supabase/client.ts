"use client";

import { createBrowserClient } from "@supabase/ssr";
import { supabaseEnv } from "./env";

/**
 * Supabase client for the browser, signed in as the current person (it shares
 * the session cookie). Used to upload plan and document files straight to
 * storage; row-level security still decides what's allowed.
 */
export function createBrowserSupabase() {
  const { url, key } = supabaseEnv();
  return createBrowserClient(url, key);
}
