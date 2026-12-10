# You Pick, I Cook — build plan

*Pick dinner on your lunch break. I'll have it ready when you get home.*

Built live at **Supabase Builder Day Toronto, 10 Dec 2026 (17:30–19:00 EST)**. The full product spec is in [SPEC.md](SPEC.md). This file records the changes we made to fit the event rules and the build order.

## What the event rules require

| Rule | How we meet it |
|---|---|
| Use Database, Auth, Storage, Edge Functions or Realtime (not just the client) | Postgres + RLS for households, pantry, recipes, picks. Auth for diner and cook. Realtime Postgres Changes for live dinner picks. |
| Live public URL, no localhost | Deploy `web/` to Vercel. |
| Public GitHub repo with commits from today | Commit and push each working feature to `main`. |
| Build during the event | Everything in this repo is written on 10 Dec 2026. |

## Changes from the spec

1. **One deploy instead of two.** The spec puts the API in a separate Express project behind a Vercel rewrite. With 90 minutes that's two projects, two sets of env vars, and a rewrite to debug. We implement the same endpoints (`GET/PUT /api/pantry`, `POST /api/receipts/parse`, `GET /api/tonight`, `PUT /api/tonight/pick`) as **Next.js route handlers** in `web/app/api/*`. The contracts, Zod validation, token checks, and server-only OpenAI key are unchanged. This avoids CORS, and an Express project can be split out later without changing the client.
2. **Joining the household.** Seed SQL can't create auth users. Instead, a `security definer` function `join_demo_household()` adds the signed-in user to the demo household. The two demo accounts sign up with email and password, then press **Join the demo kitchen**.
3. **Atomic pantry writes** go through the Postgres function `confirm_groceries(items jsonb)`. It resolves aliases, combines duplicates, upserts `pantry_items`, and returns the recipes that just became ready. All of this runs in one transaction under the caller's RLS.
4. **Dinner date** is computed in Postgres with `(now() at time zone households.timezone)::date`, so the server's clock and timezone don't matter.
5. **Background image.** We use CSS paper texture and a licensed or self-made dish photo instead of an arbitrary image found online, so the public repo has no copyright problems.
6. **Out of scope tonight:** the "Lighter meals" and "Wishlist" workflows from the spec.

## Data model (`supabase/migrations`)

- `households(id, name, timezone)`, `household_members(household_id, user_id)`
- `ingredients(id, name unique)`, `ingredient_aliases(alias unique, ingredient_id)`
- `pantry_items(household_id, ingredient_id, on_hand, updated_at)`, unique on `(household_id, ingredient_id)`
- `recipes(id, household_id, title, servings, steps text[], photo_url)`, `recipe_ingredients(recipe_id, ingredient_id)`
- `dinner_picks(household_id, dinner_date, recipe_id null, custom_name null, note, picked_by, updated_at)`, unique on `(household_id, dinner_date)`, with a check that exactly one of `recipe_id` or `custom_name` is set, and a trigger that rejects a recipe from another household
- RLS: members can read and write their own household's rows. The catalog tables are readable by everyone. The public sample is served by the `sample_menu()` security-definer function, which returns only the demo household's menu.
- `dinner_picks` is added to the `supabase_realtime` publication.

## Build order (commit and push after each step)

1. Plan, spec, and repo scaffolding
2. Supabase schema, RLS, Realtime publication, and seed
3. Next.js app shell, design tokens, and Supabase clients
4. `GET /api/tonight` with recipe matching, the Tonight screen, and the public sample menu
5. Sign-in and joining the demo household
6. `PUT /api/tonight/pick`, the dish detail page, and the note
7. Cook screen with a Realtime subscription
8. `GET/PUT /api/pantry`, Mark out, and Add by hand
9. `POST /api/receipts/parse` with OpenAI vision and the review screen
10. Deploy to Vercel and run the two-device acceptance checks

## Acceptance checks

- The public homepage shows the sample menu: two dishes ready to cook and "Missing scallions".
- Confirming scallions twice leaves one pantry row and makes Scallion Fried Rice ready. Mark out reverses this.
- A pick made on a phone appears on an open laptop's Cook screen without a refresh. Changing the note replaces it.
- A user from another household gets an empty result or is denied when reading or writing this household's rows.
