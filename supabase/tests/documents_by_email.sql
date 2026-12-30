-- A home's address for documents: who gets it, who may write to it, one
-- document per part of an email, the day's ceiling, and what a stranger sees.
-- Rolls back.
--
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/documents_by_email.sql

begin;

create or replace function pg_temp.act_as(p_uid uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
end $$;

create or replace function pg_temp.make_login(p_name text) returns uuid
language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
                          created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
  values (v, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          lower(p_name) || '@example.invalid', '', now(), now(), now(),
          '{"provider":"email","providers":["email"]}', '{}');
  perform pg_temp.act_as(v);
  perform home.upsert_profile(p_name);
  return v;
end $$;

do $$
declare
  v_ann uuid; v_ben uuid; v_house uuid; v_place uuid; v_token text; v_next text; v_row record; v_id uuid; v_other uuid; v_room uuid; v_doc home.documents;
begin
  v_ben := pg_temp.make_login('Ben');
  perform home.create_household('Other', 'Other');
  v_ann := pg_temp.make_login('Ann');
  select (home.create_household('House', 'House')).id into v_house;
  select id into v_place from home.properties where household_id = v_house;

  v_token := home.document_inbox_token(v_place);
  if v_token !~ '^[0-9a-f]{16}$' or home.document_inbox_token(v_place) <> v_token then
    raise exception 'One address, kept: %', v_token;
  end if;

  perform pg_temp.act_as(v_ben);
  begin
    perform home.document_inbox_token(v_place);
    raise exception 'A stranger was given the address';
  exception when others then
    if sqlerrm like 'A stranger%' then raise; end if;
  end;

  -- The address is not enough: the sender has to be on the home.
  select * into v_row from home.document_inbox_for(upper(v_token), 'ANN@example.invalid');
  if v_row.property_id <> v_place or v_row.household_id <> v_house or v_row.sender_id <> v_ann or v_row.room_today <> 150 then
    raise exception 'Ann forwards to her own home: %', v_row;
  end if;
  select * into v_row from home.document_inbox_for(v_token, 'ben@example.invalid');
  if v_row.property_id is null or v_row.sender_id is not null then raise exception 'Ben is known not to be on it: %', v_row; end if;
  if exists (select 1 from home.document_inbox_for('0000000000000000', 'ann@example.invalid')) then
    raise exception 'No home has that address';
  end if;

  v_id := home.file_emailed_document(v_place, v_ann, 'mail-1', 0, 'Oven receipt', 'receipt', 'Shop', '2026-08-01', 1299,
    p_document_paths => array[v_house || '/docs/1-1-oven.pdf']);
  select * into v_doc from home.documents where id = v_id;
  if v_doc.whole_house or v_doc.created_by <> v_ann or exists (select 1 from home.document_things where document_id = v_id) then
    raise exception 'It waits to be sorted: %', v_doc;
  end if;
  if home.file_emailed_document(v_place, v_ann, 'mail-1', 0, 'Again', p_notes => 'x') is not null then
    raise exception 'The same part is filed once';
  end if;
  if home.file_emailed_document(v_place, v_ann, 'mail-1', 1, '', p_notes => 'An email with no attachment') is null then
    raise exception 'A second part is its own document';
  end if;

  -- Filed first, read after, and only onto a row nobody has touched.
  if v_doc.emailed_state is not null then raise exception 'The older function says nothing of reading'; end if;
  v_id := home.file_emailed_document(v_place, v_ann, 'read', 0, 'scan', p_document_paths => array[v_house || '/docs/2-2-scan.pdf'], p_state => 'reading');
  perform home.finish_emailed_document(v_id, true, 'Tap warranty', 'warranty', 'Shop', '2026-01-02', null, '2030-01-02', '{"rooms":["Kitchen"]}');
  select * into v_doc from home.documents where id = v_id;
  if v_doc.name <> 'Tap warranty' or v_doc.emailed_state <> 'read' or v_doc.suggested ->> 'rooms' is null then
    raise exception 'The reading lands: %', v_doc;
  end if;
  perform home.finish_emailed_document(v_id, true, 'Twice');
  if (select name from home.documents where id = v_id) <> 'Tap warranty' then raise exception 'A reading lands once'; end if;

  v_other := home.file_emailed_document(v_place, v_ann, 'read', 1, 'scan 2', p_notes => 'x', p_state => 'reading');
  update home.documents set name = 'Named by Ann', updated_at = now() + interval '1 second' where id = v_other;
  perform home.finish_emailed_document(v_other, true, 'Named by a reader', p_suggested => '{"wholeHouse":true}');
  select * into v_doc from home.documents where id = v_other;
  if v_doc.name <> 'Named by Ann' or v_doc.emailed_state <> 'read' then raise exception 'Ann had answered: %', v_doc; end if;

  -- Saved together: one already answered is passed over, one elsewhere is not hers.
  perform pg_temp.act_as(v_ann);
  select id into v_room from home.locations where property_id = v_place and name = 'Kitchen';
  if home.sort_documents(v_place, jsonb_build_array(
       jsonb_build_object('id', v_id, 'location_ids', jsonb_build_array(v_room)),
       jsonb_build_object('id', v_other, 'whole_house', true),
       jsonb_build_object('id', gen_random_uuid(), 'whole_house', true))) <> 2 then
    raise exception 'Two were waiting';
  end if;
  if home.sort_documents(v_place, jsonb_build_array(jsonb_build_object('id', v_id, 'whole_house', true))) <> 0
     or (select whole_house from home.documents where id = v_id) then
    raise exception 'An answer is not written over';
  end if;
  delete from home.documents where id in (v_id, v_other);

  if exists (select 1 from home.document_inbox_missed(v_place)) then raise exception 'Nothing was missed'; end if;
  perform home.note_missed_documents(v_place, 3, 1);
  perform home.note_missed_documents(v_place, 2, 0);
  select * into v_row from home.document_inbox_missed(v_place);
  if v_row.over_limit <> 5 or v_row.too_big <> 1 then raise exception 'They add up over a day: %', v_row; end if;

  perform pg_temp.act_as(v_ben);
  begin
    perform home.sort_documents(v_place, '[]');
    raise exception 'Ben sorted Ann''s papers';
  exception when others then
    if sqlerrm like 'Ben sorted%' then raise; end if;
  end;
  begin
    perform home.document_inbox_missed(v_place);
    raise exception 'Ben saw what was missed';
  exception when others then
    if sqlerrm like 'Ben saw%' then raise; end if;
  end;

  begin
    perform home.file_emailed_document(v_place, v_ben, 'mail-2', 0, 'No', p_notes => 'x');
    raise exception 'Ben filed one';
  exception when others then
    if sqlerrm not like '%not on this home%' then raise; end if;
  end;
  begin
    perform home.file_emailed_document(v_place, v_ann, 'mail-2', 0, 'No', p_photo_paths => array['elsewhere/a.jpg']);
    raise exception 'Another household''s file';
  exception when others then
    if sqlerrm not like '%not in this household%' then raise; end if;
  end;

  for i in 1 .. 148 loop
    perform home.file_emailed_document(v_place, v_ann, 'many', i, 'One of many', p_notes => 'x');
  end loop;
  if home.file_emailed_document(v_place, v_ann, 'many', 999, 'Too many', p_notes => 'x') is not null then
    raise exception 'A hundred and fifty a day is the most';
  end if;
  if (select room_today from home.document_inbox_for(v_token, 'ann@example.invalid')) <> 0 then
    raise exception 'And it says so before any paper is read';
  end if;

  perform pg_temp.act_as(v_ann);
  v_next := home.rotate_document_inbox(v_place);
  if v_next = v_token or exists (select 1 from home.document_inbox_for(v_token, 'ann@example.invalid')) then
    raise exception 'The old address stops working';
  end if;
  if home.export_my_data()::text like '%' || v_next || '%' then raise exception 'The export holds the address'; end if;
end $$;

do $$
begin
  if has_table_privilege('authenticated', 'home.document_inboxes', 'select')
     or has_function_privilege('authenticated', 'home.document_inbox_for(text, text)', 'execute')
     or has_function_privilege('authenticated', 'home.file_emailed_document(uuid, uuid, text, integer, text, text, text, date, numeric, date, text, text[], text[], text)', 'execute')
     or has_function_privilege('authenticated', 'home.finish_emailed_document(uuid, boolean, text, text, text, date, numeric, date, jsonb)', 'execute')
     or has_function_privilege('authenticated', 'home.note_missed_documents(uuid, integer, integer)', 'execute')
     or has_function_privilege('anon', 'home.sort_documents(uuid, jsonb)', 'execute')
     or has_function_privilege('anon', 'home.document_inbox_missed(uuid)', 'execute')
     or has_function_privilege('anon', 'home.document_inbox_token(uuid)', 'execute')
     or has_function_privilege('anon', 'home.rotate_document_inbox(uuid)', 'execute') then
    raise exception 'Only the function side may read addresses or file';
  end if;
end $$;

rollback;
