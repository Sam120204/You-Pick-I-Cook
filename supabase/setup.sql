-- Generated: migrations + seed in one file for the Supabase SQL Editor.
-- You Pick, I Cook: households, pantry, recipes, dinner picks.

create table if not exists public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  timezone text not null default 'America/Toronto',
  is_sample boolean not null default false,
  is_demo boolean not null default false
);

create table if not exists public.household_members (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index if not exists household_members_user_idx on public.household_members(user_id);

create table if not exists public.ingredients (
  id uuid primary key default gen_random_uuid(),
  name text not null
);
create unique index if not exists ingredients_name_key on public.ingredients (lower(name));

create table if not exists public.ingredient_aliases (
  alias text primary key,
  ingredient_id uuid not null references public.ingredients(id) on delete cascade
);
create unique index if not exists ingredient_aliases_lower_key on public.ingredient_aliases (lower(alias));

create table if not exists public.pantry_items (
  household_id uuid not null references public.households(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete cascade,
  on_hand boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (household_id, ingredient_id)
);

create table if not exists public.recipes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  title text not null,
  servings int not null default 2,
  steps text[] not null default '{}',
  unique (household_id, title)
);

create table if not exists public.recipe_ingredients (
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id),
  amount text not null default '',
  position int not null default 0,
  primary key (recipe_id, ingredient_id)
);

create table if not exists public.dinner_picks (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  dinner_date date not null,
  recipe_id uuid references public.recipes(id) on delete set null,
  custom_name text,
  note text not null default '',
  picked_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (household_id, dinner_date),
  constraint one_choice check ((recipe_id is null) <> (custom_name is null)),
  constraint note_length check (char_length(note) <= 500),
  constraint custom_length check (custom_name is null or char_length(custom_name) between 1 and 120)
);

-- Membership helper. security definer so policies on household_members don't recurse.
create or replace function public.is_member(p_household uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.household_members
    where household_id = p_household and user_id = auth.uid()
  );
$$;

-- A picked recipe must belong to the picking household.
create or replace function public.check_pick_recipe()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.recipe_id is not null and not exists (
    select 1 from public.recipes where id = new.recipe_id and household_id = new.household_id
  ) then
    raise exception 'recipe does not belong to this household' using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists dinner_picks_check on public.dinner_picks;
create trigger dinner_picks_check before insert or update on public.dinner_picks
  for each row execute function public.check_pick_recipe();

-- Row Level Security --------------------------------------------------------
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.ingredients enable row level security;
alter table public.ingredient_aliases enable row level security;
alter table public.pantry_items enable row level security;
alter table public.recipes enable row level security;
alter table public.recipe_ingredients enable row level security;
alter table public.dinner_picks enable row level security;

drop policy if exists "members read household" on public.households;
create policy "members read household" on public.households
  for select to authenticated using (public.is_member(id));

drop policy if exists "members read membership" on public.household_members;
create policy "members read membership" on public.household_members
  for select to authenticated using (user_id = auth.uid() or public.is_member(household_id));

drop policy if exists "catalog readable" on public.ingredients;
create policy "catalog readable" on public.ingredients for select using (true);
drop policy if exists "members add ingredients" on public.ingredients;
create policy "members add ingredients" on public.ingredients for insert to authenticated with check (true);

drop policy if exists "aliases readable" on public.ingredient_aliases;
create policy "aliases readable" on public.ingredient_aliases for select using (true);

drop policy if exists "members manage pantry" on public.pantry_items;
create policy "members manage pantry" on public.pantry_items
  for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));

drop policy if exists "members read recipes" on public.recipes;
create policy "members read recipes" on public.recipes
  for select to authenticated using (public.is_member(household_id));

drop policy if exists "members read recipe ingredients" on public.recipe_ingredients;
create policy "members read recipe ingredients" on public.recipe_ingredients
  for select to authenticated using (
    exists (select 1 from public.recipes r where r.id = recipe_id and public.is_member(r.household_id))
  );

drop policy if exists "members read picks" on public.dinner_picks;
create policy "members read picks" on public.dinner_picks
  for select to authenticated using (public.is_member(household_id));
drop policy if exists "members insert picks" on public.dinner_picks;
create policy "members insert picks" on public.dinner_picks
  for insert to authenticated with check (public.is_member(household_id));
drop policy if exists "members update picks" on public.dinner_picks;
create policy "members update picks" on public.dinner_picks
  for update to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));

-- Realtime ------------------------------------------------------------------
do $$ begin
  alter publication supabase_realtime add table public.dinner_picks;
exception when duplicate_object then null; end $$;

-- Kitchen functions (run as the caller, so RLS applies) ---------------------

create or replace function public.household_today(p_household uuid)
returns date language sql stable set search_path = public as $$
  select (now() at time zone timezone)::date from public.households where id = p_household;
$$;

-- Menu: every recipe with its ingredients and on-hand state.
create or replace function public.menu_json(p_household uuid)
returns jsonb language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'title', r.title,
    'servings', r.servings,
    'steps', to_jsonb(r.steps),
    'ingredients', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', i.id, 'name', i.name, 'amount', ri.amount,
        'on_hand', coalesce(p.on_hand, false)
      ) order by ri.position), '[]'::jsonb)
      from public.recipe_ingredients ri
      join public.ingredients i on i.id = ri.ingredient_id
      left join public.pantry_items p on p.household_id = r.household_id and p.ingredient_id = ri.ingredient_id
      where ri.recipe_id = r.id
    )
  ) order by r.title), '[]'::jsonb)
  from public.recipes r where r.household_id = p_household;
$$;

-- Public, read-only sample kitchen. Exposes only the sample household's menu.
create or replace function public.sample_menu()
returns jsonb language sql stable security definer set search_path = public as $$
  select public.menu_json(id) from public.households where is_sample limit 1;
$$;
grant execute on function public.sample_menu() to anon, authenticated;

create or replace function public.ready_recipe_ids(p_household uuid)
returns setof uuid language sql stable set search_path = public as $$
  select r.id from public.recipes r
  where r.household_id = p_household
    and not exists (
      select 1 from public.recipe_ingredients ri
      where ri.recipe_id = r.id
        and not exists (
          select 1 from public.pantry_items p
          where p.household_id = p_household and p.ingredient_id = ri.ingredient_id and p.on_hand
        )
    );
$$;

-- Atomic grocery confirmation: resolve names and aliases, combine duplicates, upsert.
create or replace function public.confirm_groceries(p_household uuid, p_items jsonb)
returns jsonb language plpgsql set search_path = public as $$
declare
  before_ready uuid[];
  item jsonb;
  ing uuid;
  nm text;
  saved uuid[] := '{}';
begin
  if not public.is_member(p_household) then
    raise exception 'not a member of this household' using errcode = '42501';
  end if;

  select coalesce(array_agg(id), '{}') into before_ready from public.ready_recipe_ids(p_household) id;

  for item in select * from jsonb_array_elements(p_items) loop
    ing := nullif(item->>'ingredient_id', '')::uuid;
    if ing is null then
      nm := btrim(coalesce(item->>'name', ''));
      if nm = '' then continue; end if;
      select id into ing from public.ingredients where lower(name) = lower(nm);
      if ing is null then
        select ingredient_id into ing from public.ingredient_aliases where lower(alias) = lower(nm);
      end if;
      if ing is null then
        insert into public.ingredients(name) values (upper(left(nm, 1)) || substr(nm, 2))
        on conflict do nothing returning id into ing;
        if ing is null then select id into ing from public.ingredients where lower(name) = lower(nm); end if;
      end if;
    end if;

    insert into public.pantry_items(household_id, ingredient_id, on_hand, updated_at)
    values (p_household, ing, coalesce((item->>'on_hand')::boolean, true), now())
    on conflict (household_id, ingredient_id)
      do update set on_hand = excluded.on_hand, updated_at = now();
    saved := array_append(saved, ing);
  end loop;

  return jsonb_build_object(
    'items', (
      select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'on_hand', p.on_hand) order by i.name), '[]'::jsonb)
      from public.pantry_items p join public.ingredients i on i.id = p.ingredient_id
      where p.household_id = p_household and p.ingredient_id = any(saved)
    ),
    'newly_ready', (
      select coalesce(jsonb_agg(r.title order by r.title), '[]'::jsonb)
      from public.recipes r
      where r.id in (select public.ready_recipe_ids(p_household)) and not (r.id = any(before_ready))
    )
  );
end $$;

-- Save tonight's pick. The dinner date comes from the household's timezone.
create or replace function public.set_dinner_pick(
  p_household uuid, p_recipe uuid, p_custom text, p_note text
) returns public.dinner_picks language plpgsql set search_path = public as $$
declare
  result public.dinner_picks;
begin
  if not public.is_member(p_household) then
    raise exception 'not a member of this household' using errcode = '42501';
  end if;
  insert into public.dinner_picks(household_id, dinner_date, recipe_id, custom_name, note, picked_by)
  values (p_household, public.household_today(p_household), p_recipe, nullif(btrim(p_custom), ''), coalesce(p_note, ''), auth.uid())
  on conflict (household_id, dinner_date) do update
    set recipe_id = excluded.recipe_id,
        custom_name = excluded.custom_name,
        note = excluded.note,
        picked_by = excluded.picked_by
  returning * into result;
  return result;
end $$;

-- Demo: let a signed-in user join the shared demo household.
create or replace function public.join_demo_household()
returns uuid language plpgsql security definer set search_path = public as $$
declare hid uuid;
begin
  if auth.uid() is null then raise exception 'sign in first' using errcode = '42501'; end if;
  select id into hid from public.households where is_demo limit 1;
  insert into public.household_members(household_id, user_id) values (hid, auth.uid())
  on conflict do nothing;
  return hid;
end $$;
revoke execute on function public.join_demo_household() from anon;
grant execute on function public.join_demo_household() to authenticated;
-- Tonight's pick can hold several dishes.
alter table public.dinner_picks add column if not exists recipe_ids uuid[] not null default '{}';

create or replace function public.check_pick_recipe()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.recipe_id is not null and not (new.recipe_id = any(new.recipe_ids)) then
    new.recipe_ids := array_prepend(new.recipe_id, new.recipe_ids);
  end if;
  if exists (
    select 1 from unnest(new.recipe_ids) as x(id)
    where not exists (select 1 from public.recipes r where r.id = x.id and r.household_id = new.household_id)
  ) then
    raise exception 'recipe does not belong to this household' using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end $$;

create or replace function public.set_dinner_picks(
  p_household uuid, p_recipes uuid[], p_custom text, p_note text
) returns public.dinner_picks language plpgsql set search_path = public as $$
declare
  result public.dinner_picks;
  ids uuid[] := coalesce(p_recipes, '{}');
begin
  if not public.is_member(p_household) then
    raise exception 'not a member of this household' using errcode = '42501';
  end if;
  insert into public.dinner_picks(household_id, dinner_date, recipe_id, recipe_ids, custom_name, note, picked_by)
  values (p_household, public.household_today(p_household), ids[1], ids,
          case when cardinality(ids) = 0 then nullif(btrim(p_custom), '') end, coalesce(p_note, ''), auth.uid())
  on conflict (household_id, dinner_date) do update
    set recipe_id = excluded.recipe_id,
        recipe_ids = excluded.recipe_ids,
        custom_name = excluded.custom_name,
        note = excluded.note,
        picked_by = excluded.picked_by
  returning * into result;
  return result;
end $$;

notify pgrst, 'reload schema';
-- Repeatable seed: the public sample kitchen and the shared demo household.
-- Re-running resets both kitchens' pantries to the starting state.

insert into public.households (id, name, timezone, is_sample, is_demo) values
  ('00000000-0000-0000-0000-000000000001', 'Sample kitchen', 'America/Toronto', true, false),
  ('00000000-0000-0000-0000-000000000002', 'Demo household', 'America/Toronto', false, true)
on conflict (id) do update set name = excluded.name, timezone = excluded.timezone,
  is_sample = excluded.is_sample, is_demo = excluded.is_demo;

insert into public.ingredients (name) values
  ('Eggs'), ('Tomatoes'), ('Rice'), ('Tofu'), ('Broccoli'),
  ('Garlic'), ('Soy sauce'), ('Cooking oil'), ('Scallions')
on conflict do nothing;

insert into public.ingredient_aliases (alias, ingredient_id)
select a.alias, i.id from (values
  ('GRN ONION', 'Scallions'), ('GREEN ONION', 'Scallions'), ('GREEN ONIONS', 'Scallions'),
  ('SPRING ONION', 'Scallions'), ('SCALLION', 'Scallions'), ('ONION GREEN', 'Scallions'),
  ('EGG', 'Eggs'), ('LG EGGS', 'Eggs'), ('LARGE EGGS', 'Eggs'), ('EGGS DZ', 'Eggs'),
  ('TOMATO', 'Tomatoes'), ('ROMA TOMATO', 'Tomatoes'), ('TOMATOES ON VINE', 'Tomatoes'),
  ('JASMINE RICE', 'Rice'), ('WHITE RICE', 'Rice'),
  ('FIRM TOFU', 'Tofu'), ('EXTRA FIRM TOFU', 'Tofu'),
  ('BROCCOLI CROWN', 'Broccoli'), ('BROC CROWN', 'Broccoli'),
  ('GARLIC BULB', 'Garlic'),
  ('SOY SAUCE', 'Soy sauce'), ('LIGHT SOY SAUCE', 'Soy sauce'),
  ('CANOLA OIL', 'Cooking oil'), ('VEGETABLE OIL', 'Cooking oil'), ('VEG OIL', 'Cooking oil')
) as a(alias, ingredient)
join public.ingredients i on lower(i.name) = lower(a.ingredient)
on conflict do nothing;

do $$
declare
  hid uuid;
  rid uuid;
begin
  foreach hid in array array[
    '00000000-0000-0000-0000-000000000001'::uuid,
    '00000000-0000-0000-0000-000000000002'::uuid
  ] loop
    -- Pantry: everything on hand except scallions.
    insert into public.pantry_items (household_id, ingredient_id, on_hand)
    select hid, i.id, i.name <> 'Scallions' from public.ingredients i
    where i.name in ('Eggs','Tomatoes','Rice','Tofu','Broccoli','Garlic','Soy sauce','Cooking oil','Scallions')
    on conflict (household_id, ingredient_id) do update set on_hand = excluded.on_hand, updated_at = now();

    -- Tomato and Egg Stir-Fry
    insert into public.recipes (household_id, title, servings, steps) values (hid, 'Tomato and Egg Stir-Fry', 2, array[
      'Cut 3 tomatoes into wedges. Beat 4 eggs with a pinch of salt.',
      'Heat 2 tbsp oil over medium-high. Pour in the eggs, stir gently until just set, then move them to a plate.',
      'Add 1 tbsp oil and the tomatoes. Cook 3 minutes, pressing a few wedges so they release their juice.',
      'Season with salt and a pinch of sugar. Return the eggs, fold together for 30 seconds, and serve over rice.'
    ]) on conflict (household_id, title) do update set steps = excluded.steps, servings = excluded.servings
    returning id into rid;
    delete from public.recipe_ingredients where recipe_id = rid;
    insert into public.recipe_ingredients (recipe_id, ingredient_id, amount, position)
    select rid, i.id, x.amount, x.pos from (values
      ('Tomatoes', '3 medium', 1), ('Eggs', '4', 2), ('Cooking oil', '3 tbsp', 3)
    ) as x(name, amount, pos) join public.ingredients i on i.name = x.name;

    -- Garlic Tofu and Broccoli
    insert into public.recipes (household_id, title, servings, steps) values (hid, 'Garlic Tofu and Broccoli', 2, array[
      'Press 1 block of firm tofu for 10 minutes, then cut it into cubes. Cut 1 head of broccoli into florets.',
      'Heat 2 tbsp oil and fry the tofu until golden on two sides, about 6 minutes. Set it aside.',
      'Add the broccoli and 2 tbsp water. Cover and steam for 2 minutes.',
      'Add 3 minced garlic cloves and cook 30 seconds. Return the tofu, add 2 tbsp soy sauce, and toss to coat.'
    ]) on conflict (household_id, title) do update set steps = excluded.steps, servings = excluded.servings
    returning id into rid;
    delete from public.recipe_ingredients where recipe_id = rid;
    insert into public.recipe_ingredients (recipe_id, ingredient_id, amount, position)
    select rid, i.id, x.amount, x.pos from (values
      ('Tofu', '1 block', 1), ('Broccoli', '1 head', 2), ('Garlic', '3 cloves', 3),
      ('Soy sauce', '2 tbsp', 4), ('Cooking oil', '2 tbsp', 5)
    ) as x(name, amount, pos) join public.ingredients i on i.name = x.name;

    -- Scallion Fried Rice
    insert into public.recipes (household_id, title, servings, steps) values (hid, 'Scallion Fried Rice', 2, array[
      'Use 3 cups of cold cooked rice. Break up any clumps with your hands.',
      'Slice 4 scallions, keeping the white and green parts apart. Beat 2 eggs.',
      'Heat 2 tbsp oil until shimmering. Scramble the eggs, break them into small pieces, and add the scallion whites.',
      'Add the rice and stir-fry over high heat for 4 minutes. Season with 1 1/2 tbsp soy sauce, then toss in the scallion greens.'
    ]) on conflict (household_id, title) do update set steps = excluded.steps, servings = excluded.servings
    returning id into rid;
    delete from public.recipe_ingredients where recipe_id = rid;
    insert into public.recipe_ingredients (recipe_id, ingredient_id, amount, position)
    select rid, i.id, x.amount, x.pos from (values
      ('Rice', '3 cups cooked', 1), ('Eggs', '2', 2), ('Scallions', '4 stalks', 3),
      ('Soy sauce', '1 1/2 tbsp', 4), ('Cooking oil', '2 tbsp', 5)
    ) as x(name, amount, pos) join public.ingredients i on i.name = x.name;
  end loop;
end $$;

-- Clear the demo household's dinner picks so the Cook screen starts at "No dinner picked yet".
delete from public.dinner_picks where household_id = '00000000-0000-0000-0000-000000000002';
