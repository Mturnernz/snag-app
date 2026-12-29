-- A place can be a vehicle or a boat.
--
-- Adding another home already makes a household of its own, owned by whoever
-- adds it and seen by nobody else until they are invited (20261005120000). The
-- same is right for a car or a boat, and the one thing that was wrong for them
-- is what `seed_locations` hands every new place: a ute with a Kitchen, a
-- Laundry and a Master bedroom.
--
-- So a place says what it is. `kind` decides the areas it starts with and,
-- in the app, the icon, the words and what is suggested. Nothing about who can
-- see it or what can be done with it depends on it.
--
-- Text with a check rather than an enum: a fourth kind is then one migration,
-- not two (`alter type ... add value` has to be alone in its own).
--
-- Every place there is today is a home, which is what the default says.

alter table home.properties
  add column kind text not null default 'home';

alter table home.properties
  add constraint properties_kind_check check (kind in ('home', 'vehicle', 'boat'));

-- Same signature, so the grants are kept; the revoke is restated beside it.
create or replace function home.seed_locations(p_property_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into home.locations (property_id, name, sort_order)
  select p.id, seed.name, seed.ord
  from home.properties p
  join (values
    ('home', 'Kitchen', 1), ('home', 'Laundry', 2), ('home', 'Master bedroom', 3),
    ('vehicle', 'Engine', 1), ('vehicle', 'Interior', 2), ('vehicle', 'Exterior', 3),
    ('boat', 'Engine', 1), ('boat', 'Cabin', 2), ('boat', 'Deck', 3), ('boat', 'Hull', 4)
  ) as seed(kind, name, ord) on seed.kind = p.kind
  where p.id = p_property_id
  on conflict (property_id, name) do nothing;
$$;

revoke execute on function home.seed_locations(uuid) from public, anon, authenticated;

-- A new argument is a new function, so the old one is dropped rather than left
-- beside it: with a default on the third argument, a two-argument call would
-- match both and be refused as ambiguous. The app already in people's hands
-- sends two and gets a home, exactly as before.
drop function home.create_household(text, text);

create function home.create_household(
  p_name text,
  p_property_name text default 'Home',
  p_kind text default 'home'
)
returns home.households
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household home.households;
  v_property_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  if p_kind is null or p_kind not in ('home', 'vehicle', 'boat') then
    raise exception 'Say whether it is a home, a vehicle or a boat';
  end if;

  insert into home.households (name) values (btrim(p_name))
  returning * into v_household;

  insert into home.household_members (household_id, profile_id, role)
  values (v_household.id, auth.uid(), 'owner');

  insert into home.properties (household_id, name, kind)
  values (v_household.id, coalesce(nullif(btrim(p_property_name), ''), 'Home'), p_kind)
  returning id into v_property_id;

  insert into home.property_members (property_id, profile_id, role)
  values (v_property_id, auth.uid(), 'owner');

  perform home.seed_locations(v_property_id);

  return v_household;
end;
$$;

revoke execute on function home.create_household(text, text, text) from public, anon;
grant execute on function home.create_household(text, text, text) to authenticated;

notify pgrst, 'reload schema';
