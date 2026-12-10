import { z } from 'zod';
import { authed, HttpError, route } from '@/lib/server';

export const dynamic = 'force-dynamic';

export type PantryEntry = { id: string; name: string; on_hand: boolean };

export const GET = route(async (req) => {
  const { sb, householdId } = await authed(req);
  const { data, error } = await sb
    .from('pantry_items')
    .select('on_hand, ingredient_id, ingredients(name)')
    .eq('household_id', householdId);
  if (error) throw error;

  const items: PantryEntry[] = (data ?? [])
    .map((row) => {
      const ing = row.ingredients as unknown as { name: string } | null;
      return { id: row.ingredient_id as string, name: ing?.name ?? '', on_hand: row.on_hand as boolean };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
  return Response.json({ items });
});

const PantryBody = z.object({
  items: z
    .array(
      z
        .object({
          ingredientId: z.uuid().optional(),
          name: z.string().trim().min(1).max(60).optional(),
          onHand: z.boolean(),
        })
        .refine((i) => i.ingredientId || i.name, { message: 'Each item needs a name.' }),
    )
    .min(1, 'Choose at least one ingredient.')
    .max(60),
});

export const PUT = route(async (req) => {
  const { sb, householdId } = await authed(req);
  const parsed = PantryBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Invalid request.');

  const { data, error } = await sb.rpc('confirm_groceries', {
    p_household: householdId,
    p_items: parsed.data.items.map((i) => ({
      ingredient_id: i.ingredientId ?? null,
      name: i.name ?? null,
      on_hand: i.onHand,
    })),
  });
  if (error) throw error;
  return Response.json(data);
});
