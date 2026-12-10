import 'server-only';
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';

export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

const url = () => process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anon = () => process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

/** Anonymous client for public, read-only data (the sample kitchen and the ingredient catalog). */
export function publicClient(): SupabaseClient {
  return createClient(url(), anon(), { auth: { persistSession: false, autoRefreshToken: false } });
}

export type Authed = { sb: SupabaseClient; user: User; householdId: string };

/**
 * Verifies the caller's Supabase token and returns a client that forwards it,
 * so every query runs under the user's RLS policies.
 */
export async function authed(req: Request): Promise<Authed> {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim();
  if (!token) throw new HttpError(401, 'Sign in to continue.', 'signed_out');

  const sb = createClient(url(), anon(), {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, 'Your session expired. Sign in again.', 'signed_out');

  const { data: member, error: mErr } = await sb
    .from('household_members')
    .select('household_id')
    .eq('user_id', data.user.id)
    .order('joined_at')
    .limit(1)
    .maybeSingle();
  if (mErr) throw mErr;
  if (!member) throw new HttpError(409, 'Join a household first.', 'no_household');

  return { sb, user: data.user, householdId: member.household_id as string };
}

type Handler = (req: Request) => Promise<Response>;

export function route(fn: Handler): Handler {
  return async (req) => {
    try {
      return await fn(req);
    } catch (e) {
      if (e instanceof HttpError) {
        return Response.json({ error: e.message, code: e.code }, { status: e.status });
      }
      const pg = e as { code?: string; message?: string };
      if (pg?.code === '42501') return Response.json({ error: 'You are not a member of this household.' }, { status: 403 });
      if (pg?.code === '23514') return Response.json({ error: "That dish isn't in your cookbook." }, { status: 400 });
      console.error('api error', pg?.code, pg?.message);
      return Response.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
    }
  };
}
