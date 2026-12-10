# You Pick, I Cook

*Pick dinner on your lunch break. I'll have it ready when you get home.*

**Live demo:** https://you-pick-i-cook-wine.vercel.app

A shared kitchen for two. She picks tonight's dishes and leaves a note, and the cook sees the order appear live. The pantry decides which family recipes are ready to cook, and a weekly list keeps track of what to buy.

Built at **Supabase Builder Day Toronto** (10 Dec 2026).

| Home | Menu (her pick) | Cook (live) | Pantry |
|---|---|---|---|
| <img src="docs/screenshots/home.jpg" width="200" alt="Homepage with one-tap girlfriend and cook demo logins"> | <img src="docs/screenshots/menu.jpg" width="200" alt="Menu with two dishes selected for tonight"> | <img src="docs/screenshots/cook.jpg" width="200" alt="Cook screen showing two dishes, her note and the ingredient checklist"> | <img src="docs/screenshots/pantry.jpg" width="200" alt="Pantry with scan receipt, sample receipt and in-stock ingredients"> |

## Try it

On the homepage, choose a role. No sign-up needed:

- **I'm the girlfriend** opens the menu. Select one or more dishes, add a note with quick chips like "A little less oil", and tap **Send to the cook**.
- **I'm the cook** opens the Cook screen. The pick and note appear live, with a tab for each dish showing its ingredients and steps.

For the full flow, open the cook on a laptop and the girlfriend on a phone.

## Features

| Tab | What it does |
|---|---|
| **Menu** | *Her pick* shows the whole cookbook. *Healthy* shows lighter dishes, each with the reason it's lighter. Select several dishes, or ask for something that isn't in the cookbook. Each dish shows what's missing from the pantry. |
| **List** | The weekly grocery list. Add items, see which dish each one is for, and tick them off in the store. Ticked items move into the pantry. |
| **Pantry** | Tap an ingredient to mark it out or back in stock. **Scan receipt** turns lines like `GRN ONION` into *Scallions*. |
| **Cook** | A live view of tonight's order: her note in large type, then a tab per dish with ingredients and numbered steps. |

Receipt scanning uses a **pre-generated sample receipt** on the public demo, so visitors never trigger paid model calls. Set `RECEIPT_MODE=openai` and `OPENAI_API_KEY` on the server to use OpenAI vision instead.

## How Supabase is used

- **Postgres:** households, an ingredient catalog with receipt aliases, pantry items, recipes, and dinner picks. Grocery batches and picks are saved through Postgres functions (`confirm_groceries`, `set_dinner_picks`), each in one transaction. The dinner date comes from the household's timezone.
- **Auth:** each person has their own account. The API verifies the user's token and forwards it, so every query runs as that user.
- **Row Level Security:** members can only read and write their own household's rows. Anonymous visitors get only the public sample menu, through `sample_menu()`. A cross-household check is part of the acceptance tests.
- **Realtime:** the Cook screen subscribes to Postgres Changes on `dinner_picks`. It refetches once subscribed, after reconnecting, and when the tab regains focus.

## Stack

Next.js 16 (App Router, route handlers for `/api/*`), React 19, TypeScript, Zod, and supabase-js on Vercel. Fonts are Fraunces and Plus Jakarta Sans. Photos are from Unsplash (credited in the app).

```
web/                 Next.js app (pages + API routes)
web/scripts/         acceptance.mjs (22 end-to-end checks), demo-accounts.mjs
supabase/migrations  schema, RLS, functions, Realtime publication
supabase/seed.sql    sample kitchen + demo household (repeatable)
supabase/setup.sql   migrations + seed in one file for the SQL Editor
docs/                product spec and build plan
```

## Run locally

1. Create a Supabase project and run `supabase/setup.sql` in the SQL Editor.
2. Copy `web/.env.example` to `web/.env.local` and fill in the Supabase URL and the publishable (anon) key.
3. Run:

```bash
cd web && npm install && npm run dev
```

To run the acceptance checks, which need `SUPABASE_SECRET_KEY` in `web/.env.local`:

```bash
cd web && BASE=http://localhost:3000 node scripts/acceptance.mjs
```

## Docs

- [Product spec](docs/SPEC.md)
- [Build plan and changes from the spec](docs/PLAN.md)
