-- A repeating job belongs to Snag Home, a one-off one to Issues, and stopping a
-- repeat does not move it. Replays each through the app's own functions, then
-- rolls back.
--
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/upkeep_kind.sql

begin;

create or replace function pg_temp.make_login(p_name text) returns uuid
language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
                          created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
  values (v, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          lower(p_name) || '-' || v || '@example.invalid', '', now(), now(), now(),
          '{"provider":"email","providers":["email"]}', '{}');
  perform pg_temp.act_as(v);
  perform home.upsert_profile(p_name);
  return v;
end $$;

create or replace function pg_temp.act_as(p_uid uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
end $$;

do $$
declare
  v_house uuid; v_place uuid; v_issue uuid; v_upkeep uuid; v_changed uuid; v_old uuid;
  v_row home.snags_with_details; v_seen integer;
begin
  perform pg_temp.make_login('Mike');
  select (home.create_household('32 Le Roy', '32 Le Roy')).id into v_house;
  select id into v_place from home.properties where household_id = v_house;

  v_issue := (home.create_snag(v_place, 'Bathroom', 'Broken toilet seat')).id;
  v_upkeep := (home.create_snag(v_place, 'Lounge', 'Heat pump filter',
    p_due_at => now() + interval '1 day', p_repeat_days => 180)).id;

  if (select kind from home.snags where id = v_issue) <> 'issue' then
    raise exception 'A one-off job belongs to Issues';
  end if;
  select * into v_row from home.snags_with_details where id = v_upkeep;
  if v_row.kind <> 'upkeep' or v_row.status <> 'open' then
    raise exception 'A job made repeating is upkeep, and not started: % %', v_row.kind, v_row.status;
  end if;

  -- The app already installed makes a job repeat with update_snag.
  v_changed := (home.create_snag(v_place, 'Outside', 'Gutters')).id;
  perform home.update_snag(v_changed, p_due_at => now() + interval '365 days', p_repeat_days => 365);
  if (select kind from home.snags where id = v_changed) <> 'upkeep' then
    raise exception 'A job set repeating by the old app is upkeep';
  end if;

  -- Done once: it rolls forward and stays where it is.
  perform home.set_snag_status(v_upkeep, 'done');
  select * into v_row from home.snags_with_details where id = v_upkeep;
  if v_row.kind <> 'upkeep' or v_row.status <> 'open' or v_row.last_done_at is null
     or v_row.due_at < now() + interval '100 days' then
    raise exception 'Upkeep done once comes round again, as upkeep: %', v_row;
  end if;

  -- Stopped, as Home stops it: the repeat cleared, then finished.
  perform home.update_snag(v_upkeep, p_clear => array['repeat_days', 'due_at']);
  perform home.set_snag_status(v_upkeep, 'done');
  select * into v_row from home.snags_with_details where id = v_upkeep;
  if v_row.kind <> 'upkeep' or v_row.status <> 'done' or v_row.repeat_days is not null then
    raise exception 'Upkeep that was stopped does not turn up in Issues: %', v_row;
  end if;

  -- The backfill, against a row as it was before the column.
  v_old := (home.create_snag(v_place, 'Hallway', 'Smoke alarm battery',
    p_due_at => now() + interval '30 days', p_repeat_days => 365)).id;
  update home.snags set kind = 'issue' where id = v_old;
  update home.snags set kind = 'upkeep' where repeat_days is not null and kind <> 'upkeep';
  if (select kind from home.snags where id = v_old) <> 'upkeep'
     or (select kind from home.snags where id = v_issue) <> 'issue' then
    raise exception 'The backfill moves the repeating jobs and nothing else';
  end if;

  -- Somebody in another house sees none of it, through the restated view.
  perform pg_temp.make_login('Kim');
  set local role authenticated;
  select count(*) into v_seen from home.snags_with_details;
  reset role;
  if v_seen <> 0 then raise exception 'The view served % rows to a stranger', v_seen; end if;
end $$;

rollback;
