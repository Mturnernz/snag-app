-- A home, a vehicle and a boat, each its own household (20261230100000).
--
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 \
--     -f supabase/tests/place_kinds.sql
--
-- One transaction, rolled back. Never against the live project.
begin;

insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000000a1', 'kinds@example.test');

do $$
declare
  v_me uuid := '00000000-0000-4000-8000-0000000000a1';
  v_home uuid;
  v_ute uuid;
  v_boat uuid;

  v_wrong text;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_me, 'role', 'authenticated')::text, true);
  perform home.upsert_profile('Kinds');

  -- The app already installed sends two arguments, and still gets a home.
  select (home.create_household('32 Le Roy', '32 Le Roy')).id into v_home;
  select (home.create_household('The ute', 'The ute', 'vehicle')).id into v_ute;
  select (home.create_household('Sea Biscuit', 'Sea Biscuit', 'boat')).id into v_boat;

  if (select count(distinct household_id) from home.household_members where profile_id = v_me and role = 'owner') <> 3 then
    raise exception 'each one should be a household of its own, owned by whoever added it';
  end if;

  for v_wrong in
    select format('%s has %s, wanted %s', want.id, got.names, want.names)
    from (values
      (v_home, 'home', 'Kitchen,Laundry,Master bedroom'),
      (v_ute, 'vehicle', 'Engine,Interior,Exterior'),
      (v_boat, 'boat', 'Engine,Cabin,Deck,Hull')
    ) as want(id, kind, names)
    left join lateral (
      select p.kind, string_agg(l.name, ',' order by l.sort_order) as names
      from home.properties p join home.locations l on l.property_id = p.id
      where p.household_id = want.id group by p.kind
    ) got on true
    where got.names is distinct from want.names or got.kind is distinct from want.kind
  loop
    raise exception '%', v_wrong;
  end loop;

  begin
    perform home.create_household('Plane', 'Plane', 'plane');
    raise exception 'an unknown kind was accepted';
  exception when others then
    if sqlerrm not like 'Say whether%' then raise; end if;
  end;

  if has_function_privilege('anon', 'home.create_household(text,text,text)', 'execute') then
    raise exception 'anon can make a household';
  end if;
  raise notice 'place kinds: ok';
end;
$$;

rollback;
