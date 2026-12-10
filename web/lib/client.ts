'use client';
import { createClient } from '@supabase/supabase-js';

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
);

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

/** Calls our API with the signed-in user's access token. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const headers = new Headers(init.headers);
  if (data.session) headers.set('authorization', `Bearer ${data.session.access_token}`);
  if (init.body && !(init.body instanceof FormData)) headers.set('content-type', 'application/json');

  let res: Response;
  try {
    res = await fetch(path, { ...init, headers, cache: 'no-store' });
  } catch {
    throw new ApiError(0, "You're offline or the server didn't answer. Try again.");
  }
  const body = await res.json().catch(() => ({}));
  if (res.status === 401 && typeof window !== 'undefined') {
    // Stale demo session: clear it on this device and send the visitor back to pick a role.
    await supabase.auth.signOut({ scope: 'local' });
    window.location.href = '/';
  }
  if (!res.ok) throw new ApiError(res.status, body.error ?? 'Something went wrong. Try again.', body.code);
  return body as T;
}
