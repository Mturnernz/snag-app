-- A vehicle is a place with one record in it, and the ones already kept inside
-- a home move to a place of their own (20261231090000, 20261231090100).
--
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 \
--     -f supabase/tests/vehicles_have_a_place.sql
--
-- Run from the repo root, because it runs the move itself. One transaction,
-- rolled back. Never against the live project.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000b1', 'one@example.test'),
  ('00000000-0000-4000-8000-0000000000b2', 'two@example.test'),
  ('00000000-0000-4000-8000-0000000000b3', 'three@example.test');

create temp table made (what text primary key, id uuid);

do $$
declare
  v_one uuid := '00000000-0000-4000-8000-0000000000b1';
  v_two uuid := '00000000-0000-4000-8000-0000000000b2';
  v_home uuid; v_place uuid; v_van home.things; v_car uuid; v_photo uuid; v_shared uuid; v_oven uuid; v_part uuid;
  v_job uuid; v_paper uuid;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000b3')::text, true);
  perform home.upsert_profile('Three');
  perform set_config('request.jwt.claims', json_build_object('sub', v_two)::text, true);
  perform home.upsert_profile('Two');
  perform set_config('request.jwt.claims', json_build_object('sub', v_one)::text, true);
  perform home.upsert_profile('One');

  -- Added from Snag Home: one call, one place, one record, nobody else's.
  v_van := home.create_vehicle('Vanessa', 'caravan', 'ABC123', 'Jayco', null, '{"length":"5 m","role":"fact"}');
  if v_van.spec <> '{"length":"5 m","role":"vehicle","own":"yes","type":"caravan"}'::jsonb or v_van.serial <> 'ABC123' then
    raise exception 'the caravan came out as %', v_van;
  end if;
  if (select (kind, name)::text from home.properties where id = v_van.property_id) <> '(vehicle,Vanessa)' then
    raise exception 'its place is wrong';
  end if;
  if (select count(*) from home.household_members where household_id = v_van.household_id) <> 1 then
    raise exception 'somebody else is on it';
  end if;

  -- From the account page: a record too, or its page would have nothing to draw.
  perform home.create_household('Sea Biscuit', 'Sea Biscuit', 'boat');
  if (select count(*) from home.things where name = 'Sea Biscuit' and spec ->> 'type' = 'boat' and spec ->> 'own' = 'yes') <> 1 then
    raise exception 'a boat from the account page has no record';
  end if;

  -- One name wherever it is changed.
  perform home.rename_property(v_van.property_id, 'Van');
  if (select t.name || p.name || h.name from home.things t join home.properties p on p.id = t.property_id
      join home.households h on h.id = p.household_id where t.id = v_van.id) <> 'VanVanVan' then
    raise exception 'the names came apart';
  end if;

  begin
    perform home.create_vehicle('Plane', 'plane');
    raise exception 'an unknown type was accepted';
  exception when others then
    if sqlerrm not like 'Say whether%' then raise; end if;
  end;
  if has_function_privilege('anon', 'home.create_vehicle(text,text,text,text,text,jsonb)', 'execute') then
    raise exception 'anon can add a vehicle';
  end if;

  -- The old way: inside a home two people share.
  select (home.create_household('The house', 'The house')).id into v_home;
  select id into v_place from home.properties where household_id = v_home;
  if exists (select 1 from home.things where property_id = v_place) then raise exception 'a house came with a record'; end if;
  insert into home.household_members (household_id, profile_id, role) values (v_home, v_two, 'member');
  insert into home.property_members (property_id, profile_id, role) values (v_place, v_two, 'member');

  select (home.create_thing(v_place, 'fabric', p_name => 'Demio', p_project_item_id => null, p_spec => '{"role":"vehicle","type":"car"}')).id into v_car;
  select (home.create_thing(v_place, 'appliance', p_name => 'Tyres', p_project_item_id => null, p_spec => jsonb_build_object('vehicle', v_car))).id into v_part;
  select (home.create_thing(v_place, 'appliance', p_name => 'Oven', p_project_item_id => null)).id into v_oven;
  insert into home.snags (reference, household_id, property_id, description, reporter_id, thing_id, repeat_days, due_at)
  values ('T-1', v_home, v_place, 'Warrant of fitness', v_one, v_car, 365, now()) returning id into v_job;
  insert into home.documents (household_id, property_id, kind, name, notes, created_by)
  values (v_home, v_place, 'note', 'Serviced', 'Serviced', v_one) returning id into v_paper;
  insert into home.document_things (document_id, thing_id) values (v_paper, v_car);

  select (home.create_thing(v_place, 'fabric', p_name => 'Photographed', p_project_item_id => null, p_photo_paths => array[v_home || '/a.jpg'], p_spec => '{"role":"vehicle","type":"boat"}')).id into v_photo;
  select (home.create_thing(v_place, 'fabric', p_name => 'Shared', p_project_item_id => null, p_spec => '{"role":"vehicle","type":"car"}')).id into v_shared;
  insert into home.documents (household_id, property_id, kind, name, notes, created_by)
  values (v_home, v_place, 'note', 'Both', 'Both', v_one) returning id into v_paper;
  insert into home.document_things (document_id, thing_id) values (v_paper, v_shared), (v_paper, v_oven);

  insert into made values ('home', v_home), ('car', v_car), ('part', v_part), ('oven', v_oven), ('job', v_job),
    ('photo', v_photo), ('shared', v_shared);
end;
$$;

-- Twice, because the second must find nothing to do.
\i supabase/migrations/20261231090100_vehicles_already_added_get_a_place.sql
\i supabase/migrations/20261231090100_vehicles_already_added_get_a_place.sql

do $$
declare
  v_home uuid := (select id from made where what = 'home');
  v_new uuid := (select t.household_id from home.things t join made m on m.id = t.id where m.what = 'car');
  v_seen int;
begin
  if v_new = v_home then raise exception 'the car did not move'; end if;
  if (select count(*) from home.households where name = 'Demio') <> 1 then raise exception 'it moved twice'; end if;
  if (select household_id from home.things t join made m on m.id = t.id where m.what = 'part') <> v_new
     or (select household_id from home.snags s join made m on m.id = s.id where m.what = 'job') <> v_new
     or (select count(*) from home.documents where household_id = v_new and name = 'Serviced') <> 1 then
    raise exception 'something about the car was left behind';
  end if;
  if (select string_agg(role::text, ',' order by role::text) from home.household_members where household_id = v_new) <> 'member,owner' then
    raise exception 'the people changed';
  end if;
  if (select string_agg(l.name, ',' order by l.sort_order) from home.locations l join home.properties p on p.id = l.property_id
      where p.household_id = v_new) <> 'Engine,Interior,Exterior' then
    raise exception 'its areas are wrong';
  end if;
  if (select count(*) from home.things t join made m on m.id = t.id
      where m.what in ('oven', 'photo', 'shared') and t.household_id = v_home) <> 3 then
    raise exception 'something that should have stayed has moved';
  end if;

  -- Both of them still see it, and nobody else does.
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b2"}', true);
  select count(*) into v_seen from home.things_with_details where name = 'Demio';
  if v_seen <> 1 then raise exception 'the second person lost the car'; end if;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b3"}', true);
  select count(*) into v_seen from home.things_with_details;
  if v_seen <> 0 then raise exception 'a stranger can see % things', v_seen; end if;
  reset role;
  raise notice 'vehicles have a place: ok';
end;
$$;

rollback;
