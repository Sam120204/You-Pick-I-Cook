import { z } from 'zod';
import { authed, HttpError, route } from '@/lib/server';

export const dynamic = 'force-dynamic';

const PickBody = z
  .object({
    recipeId: z.uuid().optional(),
    recipeIds: z.array(z.uuid()).min(1).max(5).optional(),
    customName: z.string().trim().min(1).max(120).optional(),
    note: z.string().max(500).default(''),
  })
  .refine((b) => (b.recipeId || b.recipeIds ? 1 : 0) + (b.customName ? 1 : 0) === 1, {
    message: 'Choose one dish, or name something else.',
  });

export const PUT = route(async (req) => {
  const { sb, householdId } = await authed(req);
  const parsed = PickBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Invalid request.');

  const { recipeId, recipeIds, customName, note } = parsed.data;
  const ids = [...new Set(recipeIds ?? (recipeId ? [recipeId] : []))];
  const multi = await sb.rpc('set_dinner_picks', {
    p_household: householdId,
    p_recipes: ids,
    p_custom: customName ?? null,
    p_note: note.trim(),
  });
  // Fall back to the single-dish function if the multi-dish migration hasn't been applied yet.
  if (!multi.error) return Response.json({ pick: multi.data });
  if (multi.error.code !== 'PGRST202') throw multi.error;
  const { data, error } = await sb.rpc('set_dinner_pick', {
    p_household: householdId,
    p_recipe: ids[0] ?? null,
    p_custom: customName ?? null,
    p_note: note.trim(),
  });
  if (error) throw error;
  return Response.json({ pick: data });
});
