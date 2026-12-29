-- A boat, car or caravan is a place on somebody's account, and has its page.
--
-- There were two ways to keep one. Snag Home's plus made a row in `home.things`
-- inside the home being shown, so everybody on that home had it; the account
-- page made a household of its own (20261230100000), with people of its own and
-- none of the dates, parts or history the first kind has. By the owner's
-- decision it is the second, with the first one's page.
--
-- So a vehicle's or a boat's place now holds one `vehicle` record from the
-- moment it exists. Everything Snag Home draws already hangs off that record.
-- `spec.own` says the place is the vehicle's own: whatever is filed there is
-- about it, linked to it or not. It is written here and never changes.

-- Same signature, so the grants are kept.
create or replace function home.create_household(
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
  v_property home.properties;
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
  returning * into v_property;

  insert into home.property_members (property_id, profile_id, role)
  values (v_property.id, auth.uid(), 'owner');

  perform home.seed_locations(v_property.id);

  if p_kind <> 'home' then
    insert into home.things (household_id, property_id, kind, name, spec, created_by, updated_by)
    values (
      v_household.id, v_property.id, 'fabric', v_property.name,
      jsonb_build_object('role', 'vehicle', 'own', 'yes',
        'type', case p_kind when 'boat' then 'boat' else 'car' end),
      auth.uid(), auth.uid()
    );
  end if;

  return v_household;
end;
$$;

revoke execute on function home.create_household(text, text, text) from public, anon;
grant execute on function home.create_household(text, text, text) to authenticated;

-- The place and its details in one call, so a car is never left with only half.
create function home.create_vehicle(
  p_name text,
  p_type text,
  p_serial text default null,
  p_make text default null,
  p_model text default null,
  p_spec jsonb default '{}'::jsonb
)
returns home.things
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household home.households;
  v_thing home.things;
begin
  if p_type is null or p_type not in ('boat', 'car', 'caravan', 'other') then
    raise exception 'Say whether it is a boat, a car or a caravan';
  end if;
  if nullif(btrim(coalesce(p_name, '')), '') is null then
    raise exception 'Give it a name';
  end if;

  v_household := home.create_household(p_name, p_name, case p_type when 'boat' then 'boat' else 'vehicle' end);

  update home.things t set
    serial = nullif(btrim(coalesce(p_serial, '')), ''),
    make = nullif(btrim(coalesce(p_make, '')), ''),
    model = nullif(btrim(coalesce(p_model, '')), ''),
    -- What makes it a vehicle's own record is never the caller's to say.
    spec = coalesce(p_spec, '{}'::jsonb) || t.spec || jsonb_build_object('type', p_type)
  where t.household_id = v_household.id and t.spec ->> 'role' = 'vehicle'
  returning * into v_thing;

  return v_thing;
end;
$$;

revoke execute on function home.create_vehicle(text, text, text, text, text, jsonb) from public, anon;
grant execute on function home.create_vehicle(text, text, text, text, text, jsonb) to authenticated;

-- One name: the place, its household and the vehicle's own record.
create or replace function home.rename_property(p_property_id uuid, p_name text)
returns home.properties
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_property home.properties;
begin
  perform home.require_property_member(p_property_id);

  update home.properties set name = btrim(p_name)
  where id = p_property_id
  returning * into v_property;

  update home.households h set name = v_property.name
  where h.id = v_property.household_id
    and (select count(*) from home.properties p where p.household_id = h.id) = 1;

  update home.things t set name = v_property.name, updated_at = now(), updated_by = auth.uid()
  where t.property_id = v_property.id
    and t.spec ->> 'role' = 'vehicle' and t.spec ->> 'own' = 'yes';

  return v_property;
end;
$$;

revoke execute on function home.rename_property(uuid, text) from public, anon;
grant execute on function home.rename_property(uuid, text) to authenticated;

notify pgrst, 'reload schema';
