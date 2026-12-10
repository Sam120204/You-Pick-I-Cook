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
