-- Documents, through the app's own functions: what one is for, a file moved off
-- an item, the refusals, another household seeing nothing, and what a deleted
-- item or place leaves behind. Rolls back.
--
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/documents.sql

begin;

create or replace function pg_temp.act_as(p_uid uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
end $$;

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

create or replace function pg_temp.refused(p_sql text, p_words text) returns void
language plpgsql as $$
begin
  execute p_sql;
  raise exception 'Not refused: %', p_sql;
exception when others then
  if sqlerrm not like '%' || p_words || '%' then
    raise exception 'Expected "%", got "%"', p_words, sqlerrm;
  end if;
end $$;

create temp table ids (k text primary key, v uuid);
grant select on ids to authenticated;

do $$
declare
  v_mike uuid; v_leonie uuid; v_house uuid; v_place uuid; v_other uuid; v_other_place uuid;
  v_oven uuid; v_washer uuid; v_theirs uuid; v_receipt uuid; v_policy uuid; v_moved uuid; v_loose uuid;
  v_kitchen uuid; v_laundry uuid; v_made uuid;
  v_view home.documents_with_details; v_paths text[]; v_export jsonb;
begin
  v_leonie := pg_temp.make_login('Leonie');
  select (home.create_household('Bach', 'Bach')).id into v_other;
  select id into v_other_place from home.properties where household_id = v_other;
  v_theirs := (home.create_thing(p_property_id => v_other_place, p_kind => 'appliance', p_name => 'Fridge', p_project_item_id => null)).id;

  v_mike := pg_temp.make_login('Mike');
  select (home.create_household('32 Le Roy', '32 Le Roy')).id into v_house;
  select id into v_place from home.properties where household_id = v_house;
  v_oven := (home.create_thing(p_property_id => v_place, p_kind => 'appliance', p_name => 'Oven',
    p_document_paths => array[v_house || '/docs/1-1-oven.pdf', v_house || '/docs/1-2-other.pdf'], p_project_item_id => null)).id;
  v_washer := (home.create_thing(p_property_id => v_place, p_kind => 'appliance', p_name => 'Washer', p_project_item_id => null)).id;

  -- One receipt for two items.
  v_receipt := (home.create_document(v_place, '  Kitchen receipt ', 'receipt', 'Shop', '2026-08-01', 1299.5,
    '2028-08-01', null, array[v_house || '/a.jpg'], '{}', false, array[v_oven, v_washer])).id;
  select * into v_view from home.documents_with_details where id = v_receipt;
  if v_view.name <> 'Kitchen receipt' or jsonb_array_length(v_view.things) <> 2 or v_view.amount <> 1299.5 then
    raise exception 'The receipt is for both items: %', v_view;
  end if;

  -- The policy is for the house, and a document for nothing is kept.
  v_policy := (home.create_document(v_place, 'Policy', 'insurance', p_photo_paths => array[v_house || '/b.jpg'],
    p_whole_house => true)).id;
  v_loose := (home.create_document(v_place, 'Scan', p_photo_paths => array[v_house || '/c.jpg'])).id;

  -- A file already on the item moves; it is never in both places.
  v_moved := (home.create_document(v_place, 'Oven manual', 'manual',
    p_document_paths => array[v_house || '/docs/1-1-oven.pdf'], p_thing_ids => array[v_oven],
    p_from_thing_id => v_oven)).id;
  if (select document_paths from home.things where id = v_oven) <> array[v_house || '/docs/1-2-other.pdf'] then
    raise exception 'The file should have left the item';
  end if;
  perform pg_temp.refused(format(
    'select home.create_document(%L, ''Again'', p_document_paths => array[%L], p_from_thing_id => %L)',
    v_place, v_house || '/docs/1-1-oven.pdf', v_oven), 'That file has moved');

  perform pg_temp.refused(format('select home.create_document(%L, '' '', p_photo_paths => array[%L])',
    v_place, v_house || '/x.jpg'), 'Give the document a name');
  perform pg_temp.refused(format('select home.create_document(%L, ''Empty'')', v_place), 'Add a photo, a file or a note');
  perform pg_temp.refused(format('select home.create_document(%L, ''Theirs'', p_photo_paths => array[%L])',
    v_place, v_other || '/x.jpg'), 'not in this household');
  perform pg_temp.refused(format('select home.set_document_for(%L, false, array[%L]::uuid[])', v_loose, v_theirs),
    'not all recorded at this place');
  perform pg_temp.refused(format('select home.create_document(%L, ''No'', p_photo_paths => array[%L])',
    v_other_place, v_other || '/x.jpg'), '');

  -- A note needs no file, and cannot be emptied.
  v_loose := (home.create_document(v_place, 'Alarm company', 'note', p_notes => 'Call them first')).id;
  perform pg_temp.refused(format('select home.update_document(%L, ''x'', ''note'', null, null, null, null, '' '')', v_loose),
    'Delete it instead');
  if home.delete_document(v_loose) <> '{}' then raise exception 'A note leaves no files'; end if;
  v_loose := (select id from home.documents where name = 'Scan');

  -- An emptied box clears, and what it is for is replaced whole.
  perform home.update_document(v_receipt, 'Receipt', 'warranty', null, null, null, '2029-01-01', null);
  perform home.set_document_for(v_receipt, false, array[v_washer]);
  select * into v_view from home.documents_with_details where id = v_receipt;
  if v_view.from_name is not null or v_view.amount is not null or v_view.ends_on <> '2029-01-01'
     or jsonb_array_length(v_view.things) <> 1 then
    raise exception 'The edit did not take: %', v_view;
  end if;

  -- A plan and a report are kinds, and private is kept by an edit that does not mention it.
  perform home.update_document(v_receipt, 'Receipt', 'plan', null, null, null, '2029-01-01', null, true);
  perform home.update_document(v_receipt, 'Receipt', 'report', null, null, null, '2029-01-01', null);
  select * into v_view from home.documents_with_details where id = v_receipt;
  if v_view.kind <> 'report' or not v_view.private then raise exception 'Private did not hold: %', v_view; end if;
  if (select private from home.documents where id = v_loose) then raise exception 'Private is only ever chosen'; end if;

  -- One paper about two rooms, and an item in one of them.
  v_kitchen := (select id from home.locations where property_id = v_place and name = 'Kitchen');
  v_laundry := (select id from home.locations where property_id = v_place and name = 'Laundry');
  perform home.set_document_for(v_receipt, false, array[v_oven], array[v_laundry, v_kitchen]);
  select * into v_view from home.documents_with_details where id = v_receipt;
  if jsonb_array_length(v_view.rooms) <> 2 or jsonb_array_length(v_view.things) <> 1 then
    raise exception 'Two rooms and an item: %', v_view;
  end if;
  -- The app already installed names no rooms, and must not clear them.
  perform home.set_document_for(v_receipt, false, array[v_washer]);
  if (select count(*) from home.document_rooms where document_id = v_receipt) <> 2 then
    raise exception 'An app that sends no rooms leaves them';
  end if;
  perform pg_temp.refused(format('select home.set_document_for(%L, false, ''{}'', array[%L]::uuid[])', v_receipt,
    (select id from home.locations where property_id = v_other_place limit 1)), 'not all rooms at this place');
  -- A rename follows; a room removed drops its tag and keeps the paper.
  perform home.rename_location(v_laundry, 'Wash house');
  perform home.delete_location(v_kitchen);
  select * into v_view from home.documents_with_details where id = v_receipt;
  if v_view.rooms -> 0 ->> 'name' <> 'Wash house' or jsonb_array_length(v_view.rooms) <> 1 then
    raise exception 'The rooms should be the wash house: %', v_view.rooms;
  end if;
  v_made := (home.create_document(v_place, 'Waterproofing', 'certificate', p_photo_paths => array[v_house || '/w.jpg'],
    p_location_ids => array[v_laundry])).id;
  if not exists (select 1 from home.document_rooms where document_id = v_made and location_id = v_laundry) then
    raise exception 'A new document carries its rooms';
  end if;
  perform home.set_document_for(v_made, false, '{}', '{}');
  if exists (select 1 from home.document_rooms where document_id = v_made) then raise exception 'An empty set clears'; end if;
  perform home.delete_document(v_made);

  -- Deleting the item keeps the paper.
  delete from home.things where id = v_washer;
  select * into v_view from home.documents_with_details where id = v_receipt;
  if v_view.id is null or v_view.things <> '[]'::jsonb then raise exception 'The receipt outlives the washer'; end if;

  v_paths := home.household_file_paths(v_house);
  if not (array[v_house || '/a.jpg', v_house || '/b.jpg', v_house || '/docs/1-1-oven.pdf'] <@ v_paths) then
    raise exception 'A deleted household would strand files: %', v_paths;
  end if;

  if home.delete_document(v_loose) <> array[v_house || '/c.jpg'] then raise exception 'Delete says what to clear'; end if;
  insert into ids values ('mike', v_mike), ('leonie', v_leonie), ('policy', v_policy), ('place', v_place);
end $$;

-- As the people themselves, so the policies decide.
set local role authenticated;

do $$
declare v_export jsonb;
begin
  perform pg_temp.act_as((select v from ids where k = 'mike'));
  if (select count(*) from home.documents_with_details) <> 3 then raise exception 'Mike sees his three'; end if;
  v_export := home.export_my_data();
  if jsonb_array_length(v_export -> 'documents') <> 3 or v_export -> 'document_things' is null
     or jsonb_array_length(v_export -> 'document_rooms') <> 1 then
    raise exception 'The export carries the documents';
  end if;

  perform pg_temp.act_as((select v from ids where k = 'leonie'));
  if (select count(*) from home.documents) + (select count(*) from home.document_things)
     + (select count(*) from home.document_rooms)
     + (select count(*) from home.documents_with_details) <> 0 then
    raise exception 'Another household sees nothing';
  end if;
  perform pg_temp.refused(format('select home.delete_document(%L)', (select v from ids where k = 'policy')), 'no longer exists');
  perform pg_temp.refused(format('select home.update_document(%L, ''x'', ''other'', null, null, null, null, null)',
    (select v from ids where k = 'policy')), 'no longer exists');
  perform pg_temp.refused(format('select home.set_document_for(%L, true, null)', (select v from ids where k = 'policy')), 'no longer exists');

  perform pg_temp.act_as((select v from ids where k = 'mike'));
  perform pg_temp.refused('insert into home.documents (name) values (''x'')', 'permission denied');
  perform pg_temp.refused('delete from home.document_things', 'permission denied');
end $$;

reset role;
rollback;
\echo documents ok
