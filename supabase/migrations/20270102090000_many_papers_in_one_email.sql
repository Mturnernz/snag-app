-- ============================================================================
-- Many papers in one email, checked together.
-- ============================================================================
--
-- `20261230090000` let a home be emailed one receipt at a time. *Find my house
-- papers* sends twenty emails at once, so three things change:
--
-- - **150 papers a day, not fifty** (the owner's decision), over the last 24
--   hours rather than the server's day, which turns over at lunchtime here.
--   What did not fit is counted and said (`document_inbox_missed`): a paper
--   dropped in silence is one somebody thinks they have.
-- - **A paper is filed before it is read.** Reading sixty takes minutes, and a
--   worker stopped half way must lose readings and never papers. So a row says
--   how far it has got (`emailed_state`).
-- - **What the reading thought it was about is kept** (`suggested`), as a
--   suggestion: the app matches it to items and rooms and somebody saves it.
--
-- The function already deployed goes on working: its calls name their
-- arguments, and every new one has a default.

alter table home.documents
  add column emailed_state text check (emailed_state in ('reading', 'read', 'unread')),
  add column suggested jsonb not null default '{}'::jsonb;

create or replace view home.documents_with_details with (security_invoker = true) as
select d.id, d.household_id, d.property_id, d.kind, d.name, d.from_name, d.dated, d.amount,
  d.ends_on, d.notes, d.photo_paths, d.document_paths, d.whole_house,
  d.created_by, d.created_at, d.updated_at,
  coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', t.id, 'name', t.name, 'make', t.make, 'model', t.model, 'room', t.room, 'kind', t.kind
    ) order by t.name, t.id)
    from home.document_things dt
    join home.things t on t.id = dt.thing_id
    where dt.document_id = d.id
  ), '[]'::jsonb) as things,
  d.private,
  coalesce((
    select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name) order by l.sort_order, l.name)
    from home.document_rooms dr
    join home.locations l on l.id = dr.location_id
    where dr.document_id = d.id
  ), '[]'::jsonb) as rooms,
  d.emailed_state,
  d.suggested
from home.documents d;

-- ------------------------------------------------------------ what did not fit

alter table home.document_inboxes
  add column missed_at timestamptz,
  add column missed_limit integer not null default 0,
  add column missed_size integer not null default 0;

create function home.note_missed_documents(p_property_id uuid, p_limit integer, p_size integer)
returns void
language sql
security definer
set search_path = ''
as $$
  update home.document_inboxes
  set missed_limit = greatest(0, p_limit) + case when missed_at > now() - interval '24 hours' then missed_limit else 0 end,
      missed_size = greatest(0, p_size) + case when missed_at > now() - interval '24 hours' then missed_size else 0 end,
      missed_at = now()
  where property_id = p_property_id;
$$;

revoke execute on function home.note_missed_documents(uuid, integer, integer) from public, anon, authenticated;
grant execute on function home.note_missed_documents(uuid, integer, integer) to service_role;

create function home.document_inbox_missed(p_property_id uuid)
returns table (over_limit integer, too_big integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform home.require_property_member(p_property_id);
  return query
    select i.missed_limit, i.missed_size from home.document_inboxes i
    where i.property_id = p_property_id and i.missed_at > now() - interval '24 hours';
end;
$$;

revoke execute on function home.document_inbox_missed(uuid) from public, anon;
grant execute on function home.document_inbox_missed(uuid) to authenticated;

-- --------------------------------------------------------- the function's side

-- As it was, with the new ceiling and the home's own room names, which are what
-- a reading may suggest. A boat's or a car's place has no room pages.
drop function home.document_inbox_for(text, text);
create function home.document_inbox_for(p_token text, p_from text)
returns table (property_id uuid, household_id uuid, sender_id uuid, room_today integer, rooms text[])
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.household_id,
    (select pm.profile_id
       from home.property_members pm
       join auth.users u on u.id = pm.profile_id
      where pm.property_id = p.id
        and lower(u.email) = lower(btrim(p_from))
      limit 1),
    greatest(0, 150 - (
      select count(*) from home.documents d
      where d.household_id = p.household_id and d.source_ref is not null and d.created_at > now() - interval '24 hours'
    ))::integer,
    case when p.kind = 'home' then array(
      select l.name from home.locations l where l.property_id = p.id order by l.sort_order, l.name
    ) else '{}'::text[] end
  from home.document_inboxes i
  join home.properties p on p.id = i.property_id
  where i.token = lower(btrim(p_token));
$$;

revoke execute on function home.document_inbox_for(text, text) from public, anon, authenticated;
grant execute on function home.document_inbox_for(text, text) to service_role;

drop function home.file_emailed_document(uuid, uuid, text, integer, text, text, text, date, numeric, date, text, text[], text[]);
create function home.file_emailed_document(
  p_property_id uuid,
  p_sender_id uuid,
  p_source_ref text,
  p_source_part integer,
  p_name text,
  p_kind text default 'other',
  p_from_name text default null,
  p_dated date default null,
  p_amount numeric default null,
  p_ends_on date default null,
  p_notes text default null,
  p_photo_paths text[] default '{}',
  p_document_paths text[] default '{}',
  p_state text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household uuid;
  v_id uuid;
begin
  if nullif(btrim(coalesce(p_source_ref, '')), '') is null or p_source_part is null then
    raise exception 'An emailed document needs the email it came from';
  end if;
  select household_id into v_household from home.properties where id = p_property_id;
  if v_household is null then
    raise exception 'No such home';
  end if;
  if not exists (
    select 1 from home.property_members where property_id = p_property_id and profile_id = p_sender_id
  ) then
    raise exception 'That sender is not on this home';
  end if;
  perform home.require_household_files(v_household, coalesce(p_photo_paths, '{}') || coalesce(p_document_paths, '{}'));

  if (select count(*) from home.documents d
      where d.household_id = v_household and d.source_ref is not null
        and d.created_at > now() - interval '24 hours') >= 150 then
    return null;
  end if;

  insert into home.documents (
    household_id, property_id, kind, name, from_name, dated, amount, ends_on, notes,
    photo_paths, document_paths, source_ref, source_part, emailed_state, created_by, updated_by
  ) values (
    v_household, p_property_id, coalesce(p_kind, 'other'),
    coalesce(nullif(btrim(left(coalesce(p_name, ''), 120)), ''), 'Emailed document'),
    nullif(btrim(coalesce(p_from_name, '')), ''), p_dated, p_amount, p_ends_on,
    nullif(btrim(coalesce(p_notes, '')), ''),
    coalesce(p_photo_paths, '{}'), coalesce(p_document_paths, '{}'),
    btrim(p_source_ref), p_source_part, p_state, p_sender_id, p_sender_id
  )
  on conflict (property_id, source_ref, source_part) where source_ref is not null do nothing
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function home.file_emailed_document(uuid, uuid, text, integer, text, text, text, date, numeric, date, text, text[], text[], text)
  from public, anon, authenticated;
grant execute on function home.file_emailed_document(uuid, uuid, text, integer, text, text, text, date, numeric, date, text, text[], text[], text)
  to service_role;

/*
 * What the reading of a filed paper said. Details land only on a row nobody has
 * touched since it arrived: somebody who has already named it has answered.
 */
create function home.finish_emailed_document(
  p_document_id uuid,
  p_read boolean,
  p_name text default null,
  p_kind text default null,
  p_from_name text default null,
  p_dated date default null,
  p_amount numeric default null,
  p_ends_on date default null,
  p_suggested jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_read then
    update home.documents
    set name = coalesce(nullif(btrim(left(coalesce(p_name, ''), 120)), ''), name),
        kind = coalesce(p_kind, kind),
        from_name = nullif(btrim(coalesce(p_from_name, '')), ''),
        dated = p_dated, amount = p_amount, ends_on = p_ends_on
    where id = p_document_id and emailed_state = 'reading' and updated_at = created_at;
  end if;
  update home.documents
  set emailed_state = case when p_read then 'read' else 'unread' end,
      suggested = coalesce(p_suggested, '{}'::jsonb)
  where id = p_document_id and emailed_state = 'reading';
end;
$$;

revoke execute on function home.finish_emailed_document(uuid, boolean, text, text, text, date, numeric, date, jsonb)
  from public, anon, authenticated;
grant execute on function home.finish_emailed_document(uuid, boolean, text, text, text, date, numeric, date, jsonb)
  to service_role;

-- ------------------------------------------------------------- saving them all

/*
 * What several papers are for, in one call. One the other phone has deleted or
 * already answered is passed over, because this only ever saves suggestions;
 * the answer is how many were saved.
 */
create function home.sort_documents(p_property_id uuid, p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
  v_id uuid;
  v_saved integer := 0;
begin
  perform home.require_property_member(p_property_id);
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 500 then
    raise exception 'That is too many documents to save at once';
  end if;
  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_id := (v_row ->> 'id')::uuid;
    continue when not exists (
      select 1 from home.documents d
      where d.id = v_id and d.property_id = p_property_id and not d.whole_house
        and not exists (select 1 from home.document_things t where t.document_id = d.id)
        and not exists (select 1 from home.document_rooms r where r.document_id = d.id)
    );
    perform home.set_document_for(
      v_id,
      coalesce((v_row ->> 'whole_house')::boolean, false),
      array(select e::uuid from jsonb_array_elements_text(coalesce(v_row -> 'thing_ids', '[]'::jsonb)) e),
      array(select e::uuid from jsonb_array_elements_text(coalesce(v_row -> 'location_ids', '[]'::jsonb)) e)
    );
    v_saved := v_saved + 1;
  end loop;
  return v_saved;
end;
$$;

revoke execute on function home.sort_documents(uuid, jsonb) from public, anon;
grant execute on function home.sort_documents(uuid, jsonb) to authenticated;

notify pgrst, 'reload schema';
