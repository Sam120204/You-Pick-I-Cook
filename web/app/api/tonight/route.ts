import { authed, route } from '@/lib/server';
import { rankMenu, type DinnerPick, type Recipe, type TonightResponse } from '@/lib/menu';

export const dynamic = 'force-dynamic';

export const GET = route(async (req) => {
  const { sb, householdId } = await authed(req);

  const [menu, today] = await Promise.all([
    sb.rpc('menu_json', { p_household: householdId }),
    sb.rpc('household_today', { p_household: householdId }),
  ]);
  if (menu.error) throw menu.error;
  if (today.error) throw today.error;
  const date = today.data as string;

  const pick = await sb
    .from('dinner_picks')
    .select('*')
    .eq('household_id', householdId)
    .eq('dinner_date', date)
    .maybeSingle();
  if (pick.error) throw pick.error;

  const body: TonightResponse = {
    date,
    householdId,
    recipes: rankMenu((menu.data ?? []) as Recipe[]),
    pick: (pick.data as DinnerPick | null) ?? null,
  };
  return Response.json(body);
});
