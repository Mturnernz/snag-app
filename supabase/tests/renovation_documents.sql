-- A document for a renovation, through the app's own functions: the invoice it
-- makes, the corrections that follow it, paid and not paid, the refusals, and
-- what is left when either end goes. Rolls back.
--
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/renovation_documents.sql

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
          lower(p_name) || '-' || v || '@example.invalid', '', now(), now(), now(),
          '{"provider":"email","providers":["email"]}', '{}');
  perform pg_temp.act_as(v);
  perform home.upsert_profile(p_name);
  return v;
end $$;
create or replace function pg_temp.refused(p_sql text, p_words text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm not like '%' || p_words || '%' then raise exception 'Expected "%", got "%"', p_words, sqlerrm; end if;
    return;
  end;
  raise exception 'Not refused: %', p_sql;
end $$;

do $$
declare
  v_jo uuid; v_sam uuid; v_house uuid; v_place uuid; v_other uuid; v_job uuid; v_job2 uuid; v_theirs uuid;
  v_doc uuid; v_plan uuid; v_quote uuid; v_row record;
begin
  v_jo := pg_temp.make_login('Jo');
  select (home.create_household('Bach', 'Bach')).id into v_house;
  select id into v_other from home.properties where household_id = v_house;
  v_theirs := (home.create_project(v_other, 'Bach kitchen')).id;

  v_sam := pg_temp.make_login('Sam');
  select (home.create_household('House', 'House')).id into v_house;
  select id into v_place from home.properties where household_id = v_house;
  v_job := (home.create_project(v_place, 'Downstairs', p_budget => 1000)).id;
  v_job2 := (home.create_project(v_place, 'Deck')).id;

  -- An invoice counts, once, in the total both apps read.
  v_doc := (home.create_document(v_place, 'Tiles', 'receipt', 'Tile shop', '2026-09-16', 400,
    p_document_paths => array[v_house || '/docs/1-1-tiles.pdf'])).id;
  assert (select quote_id from home.documents where id = v_doc) is null;
  perform home.set_document_project(v_doc, v_job);
  select * into v_row from home.documents_with_details where id = v_doc;
  v_quote := v_row.quote_id;
  assert v_quote is not null and v_row.project_name = 'Downstairs';
  select * into v_row from home.project_quotes_with_totals where id = v_quote;
  assert v_row.kind = 'invoice' and v_row.amount_incl = 400 and v_row.unpaid = 400 and v_row.supplier = 'Tile shop'
    and v_row.reach_project_id = v_job and v_row.dated = '2026-09-16' and cardinality(v_row.document_paths) = 0;
  select * into v_row from home.projects_with_totals where id = v_job;
  assert v_row.invoiced_total = 400 and v_row.committed_total = 400, 'counted once';

  -- Paid, and a correction keeps it paid.
  perform home.set_invoice_paid(v_quote, true);
  perform home.set_invoice_paid(v_quote, true);
  assert (select count(*) from home.project_payments where quote_id = v_quote) = 1;
  perform home.update_document(v_doc, 'Tiles', 'receipt', 'Tile shop', '2026-09-16', 450, null, null);
  select * into v_row from home.project_quotes_with_totals where id = v_quote;
  assert v_row.amount_incl = 450 and v_row.unpaid = 0;
  perform home.set_invoice_paid(v_quote, false);
  assert (select unpaid from home.project_quotes_with_totals where id = v_quote) = 450;
  perform home.add_payment(v_quote, 50, true, '2026-10-01');
  perform pg_temp.refused(format('select home.set_invoice_paid(%L, false)', v_quote), 'Snag Projects');
  perform home.set_invoice_paid(v_quote, true);
  assert (select unpaid from home.project_quotes_with_totals where id = v_quote) = 0;

  -- Moved to another renovation, it takes its payments along.
  perform home.set_document_project(v_doc, v_job2);
  assert (select invoiced_total from home.projects_with_totals where id = v_job) is null;
  assert (select paid_total from home.projects_with_totals where id = v_job2) = 450;

  -- A plan has no money in it. One that turns out not to be an invoice stops counting.
  v_plan := (home.create_document(v_place, 'Floor plan', 'plan', p_document_paths => array[v_house || '/docs/1-2-plan.pdf'])).id;
  perform home.set_document_project(v_plan, v_job2, true);
  assert (select quote_id from home.documents where id = v_plan) is null;
  perform home.update_document(v_doc, 'Tiles', 'other', 'Tile shop', null, 450, null, null);
  assert not exists (select 1 from home.project_quotes where id = v_quote);
  assert (select quote_id is null and project_id = v_job2 from home.documents where id = v_doc);
  perform home.update_document(v_doc, 'Tiles', 'receipt', 'Tile shop', null, 450, null, null);
  select quote_id into v_quote from home.documents where id = v_doc;
  assert v_quote is not null;

  -- Deleted in Snag Projects: the document stays. Saved again as paid, it counts again.
  perform home.delete_quote(v_quote);
  assert (select quote_id is null from home.documents where id = v_doc);
  perform home.set_document_project(v_doc, v_job, true);
  select quote_id into v_quote from home.documents where id = v_doc;
  assert (select unpaid from home.project_quotes_with_totals where id = v_quote) = 0;

  -- Refusals.
  perform pg_temp.refused(format('select home.set_document_project(%L, %L)', v_doc, v_theirs), 'not at this place');
  perform pg_temp.act_as(v_jo);
  perform pg_temp.refused(format('select home.set_document_project(%L, null)', v_doc), 'no longer exists');
  perform pg_temp.refused(format('select home.set_invoice_paid(%L, false)', v_quote), 'no longer exists');
  perform pg_temp.act_as(v_sam);

  -- The renovation goes and the paper stays; the paper goes and its invoice goes.
  perform home.delete_project(v_job);
  assert (select project_id is null and quote_id is null from home.documents where id = v_doc);
  perform home.set_document_project(v_doc, v_job2);
  select quote_id into v_quote from home.documents where id = v_doc;
  perform home.delete_document(v_doc);
  assert not exists (select 1 from home.project_quotes where id = v_quote);

  assert not has_function_privilege('anon', 'home.set_invoice_paid(uuid, boolean)', 'execute');
  assert not has_function_privilege('anon', 'home.set_document_project(uuid, uuid, boolean)', 'execute');
  raise notice 'renovation documents: ok';
end $$;

rollback;
