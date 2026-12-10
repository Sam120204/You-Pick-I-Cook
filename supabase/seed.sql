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
