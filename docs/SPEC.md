# You Pick, I Cook — product spec

*Pick dinner on your lunch break. I'll have it ready when you get home.*

Imagine you're the cook in your relationship. On Sunday, you and your girlfriend buy groceries together. On Wednesday, halfway through a long shift, she opens your menu and spots the tomato and egg stir-fry you make for her. She picks it and writes, "Extra tomato, a little less oil." When you start dinner, her note is waiting beside the recipe.

**You Pick, I Cook** turns a grocery receipt into a shared pantry, uses that pantry to show which family recipes are ready to cook, and sends tonight's choice to the person cooking. The first release is an English-only, mobile-friendly website.

> Implementation notes and changes for Builder Day are in [PLAN.md](PLAN.md). Notably, the API runs as Next.js route handlers in the same Vercel project instead of a separate Express deployment.

## Technology choices

| Part | Technology | Responsibility |
|---|---|---|
| Website in `web/` | Next.js App Router, React, TypeScript, CSS Modules, Vercel | Render Tonight, Pantry, and Cook. Handle photo capture, editable forms, sign-in, and live updates. Use CSS variables for type, color, and spacing across screens. |
| API (spec: Express in `api/`; built: `web/app/api`) | TypeScript, Zod | Verify the Supabase user token, validate requests, call the receipt model, resolve ingredient names, match recipes, and save dinner choices. |
| Database and identity | Supabase Postgres, Auth, Row Level Security | Store household membership, ingredients, recipes, and picks. Forward the verified user's token on database calls. Policies scope reads and writes to the user's household. |
| Live delivery | Supabase Realtime with Postgres Changes | Notify the cook's browser when a dinner pick changes. Postgres holds the authoritative choice and note. |
| Receipt recognition | OpenAI Responses API, official Node SDK, image input and structured output | Extract grocery lines from the receipt. Configure the vision-capable model with a server-side environment variable. Keep the API key on the server. |
| Shared assets in `supabase/` | SQL migrations and repeatable seed SQL | Set up tables, membership policies, the Realtime publication, starter ingredients, and the household cookbook. |

## The starting kitchen

The sample kitchen has **eggs, tomatoes, rice, tofu, broccoli, garlic, soy sauce, and cooking oil** on hand. Scallions are in the ingredient catalog, ready to match a receipt, but start out of stock. All listed recipe ingredients are required. The pantry tracks presence, not quantity. Family members can mark an item out when they finish it.

| Recipe on the menu | Required pantry items | First thing the diner sees |
|---|---|---|
| Tomato and Egg Stir-Fry | Tomatoes, eggs, cooking oil | Ready to cook |
| Garlic Tofu and Broccoli | Tofu, broccoli, garlic, soy sauce, cooking oil | Ready to cook |
| Scallion Fried Rice | Rice, eggs, scallions, soy sauce, cooking oil | Missing scallions |

A receipt containing "GRN ONION" can turn Scallion Fried Rice into tonight's third available dish.

## Household workflow

1. **Open the kitchen.** The public homepage shows the sample menu, labeled "Sample kitchen" and read-only. Diner and cook sign in with separate accounts in the same demo household (timezone `America/Toronto`). The Cook screen always shows the current local dinner date.
2. **Photograph and review a receipt.** From Pantry, tap **Scan receipt**. Show a thumbnail and a **Read receipt** button. Resize the photo to about 2,000 px on its longest edge and under 3 MB. Offer **Add by hand**. The server checks the image's size and type, then asks the model for `{label, suggested ingredient or null, category: grocery|non-food|unclear}`. It skips totals, taxes, and tender lines. Receipt text is treated as data. Photos are not stored and are not logged. The review screen shows the printed label beside an editable name. Unclear rows start unchecked and non-food rows are excluded. On a timeout, keep the photo for a retry. *Done when* a real receipt produces editable rows and closing the review leaves the pantry untouched.
3. **Confirm groceries.** **Add N ingredients** validates the rows, resolves aliases, combines duplicates, and writes atomically. Show feedback such as "Scallions added. You can now make Scallion Fried Rice." On failure, keep the edited list. **Mark out** sets an item out of stock. A pick never uses up ingredients. *Done when* scanning scallions twice leaves one pantry entry and marking them out brings back "Missing scallions".
4. **Browse.** Rank dishes by how many ingredients are missing, then alphabetically. Each dish shows its exact missing names. A ready dish offers **Pick for tonight**. A dish with missing items offers **Request anyway**. **Ask for something else** takes a custom dish name and note.
5. **Choose dinner and deliver the note.** Upsert one pick per household per dinner date, computed on the server. Show **"Tonight's pick saved."** only after the save succeeds. Cook shows the dish and the note in large type, with ingredients and steps below. Before a pick exists, it shows "No dinner picked yet". It subscribes to Realtime, refetches once the subscription is ready, and refetches after a reconnect or when the tab is focused. *Done when* a pick made on a phone appears on an open laptop without a refresh.

## API contracts

| Endpoint | Request and result |
|---|---|
| `GET /api/pantry` | The household's pantry entries with canonical IDs, names, and on-hand state. |
| `POST /api/receipts/parse` | One image in, proposed editable items out. Writes nothing. Returns a retryable error if the model fails. |
| `PUT /api/pantry` | A batch of reviewed ingredient IDs or new names with on-hand values. Returns the saved items and any dishes that just became available. |
| `GET /api/tonight` | The household's local date, ranked recipes with their missing ingredients, and the saved pick. |
| `PUT /api/tonight/pick` | A recipe ID or custom name, plus an optional note. Returns the saved pick and its update time. |

## Visual direction

The design looks like a menu written for your own kitchen: warm paper background, dish names and the personal note at the center, fine rules between rows, and color only for actions and selection. No gradients, chat bubbles, glass panels, badges, or heavy card shadows. Keyboard focus is visible, inputs are labeled, tap targets are at least 44 px, and save errors appear inline. Check layouts at 390 px wide and on a laptop.

## Later

- **Lighter meals**, filtered with reviewed recipe attributes and linked to [Canada's Food Guide](https://food-guide.canada.ca/en/food-guide-snapshot/).
- **Wishlist to shopping list**, which lists only the missing ingredients for a craving.

## Working agreement

Public repository. Commit and push each feature as it works. Keep API keys, credentials, and real receipt images out of Git.
