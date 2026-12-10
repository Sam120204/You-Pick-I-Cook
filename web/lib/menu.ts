export type MenuIngredient = { id: string; name: string; amount: string; on_hand: boolean };
export type Recipe = {
  id: string;
  title: string;
  servings: number;
  steps: string[];
  ingredients: MenuIngredient[];
};
export type RankedRecipe = Recipe & { missing: string[] };

export type DinnerPick = {
  id: string;
  household_id: string;
  dinner_date: string;
  recipe_id: string | null;
  recipe_ids?: string[];
  custom_name: string | null;
  note: string;
  picked_by: string | null;
  updated_at: string;
};

export type TonightResponse = {
  date: string;
  householdId: string;
  recipes: RankedRecipe[];
  pick: DinnerPick | null;
};

/** Fewest missing ingredients first, then alphabetical. Deterministic for the same input. */
export function rankMenu(recipes: Recipe[]): RankedRecipe[] {
  return recipes
    .map((r) => ({ ...r, missing: r.ingredients.filter((i) => !i.on_hand).map((i) => i.name) }))
    .sort((a, b) => a.missing.length - b.missing.length || a.title.localeCompare(b.title, 'en'));
}

export function listJoin(words: string[]): string {
  if (words.length <= 1) return words.join('');
  if (words.length === 2) return `${words[0]} and ${words[1]}`;
  return `${words.slice(0, -1).join(', ')}, and ${words[words.length - 1]}`;
}

export function inventoryLine(missing: string[]): string {
  if (missing.length === 0) return 'Ready to cook';
  return `Missing ${listJoin(missing.map((m) => m.toLowerCase()))}`;
}

export function formatDinnerDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-CA', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

/** All dishes in a pick, oldest schema included (single recipe_id). */
export function pickedIds(p: DinnerPick | null): string[] {
  if (!p) return [];
  if (p.recipe_ids && p.recipe_ids.length) return p.recipe_ids;
  return p.recipe_id ? [p.recipe_id] : [];
}
