-- ============================================================================
-- A document is a record of its own.
-- ============================================================================
--
-- Until now a manual was a storage key on `things.document_paths` and nothing
-- else: no date, no cost, no end date, and one item only. On the live record
-- that left 49 things holding two documents between them. A receipt covers the
-- dishwasher *and* the oven; an insurance policy is about no item at all; and a
-- warranty's one useful fact is the day it ends.
--
-- - **What a document is for is a join table**, `home.document_things`, or
--   `whole_house`, or neither. Neither is *To sort*: a paper photographed in a
--   hurry is kept, and somebody says what it is for later.
-- - **`things.document_paths` stays as it is.** The app already installed
--   writes it. A file there is listed beside the documents, and giving it
--   details *moves* its key into a document (`p_from_thing_id`), in one
--   transaction, so no file is ever in both places.
-- - **An item deleted leaves its documents.** The link goes; the receipt stays
--   and is back under *To sort*.
--
-- Additive: no column, view or function the installed apps call changes shape.

create table home.documents (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references home.households(id) on delete cascade,
  property_id uuid not null references home.properties(id) on delete cascade,
  kind text not null default 'other' constraint documents_kind check (
    kind in ('receipt', 'warranty', 'manual', 'certificate', 'insurance', 'council', 'ownership', 'note', 'other')
  ),
  name text not null constraint documents_name check (char_length(btrim(name)) between 1 and 120),
  -- Who it came from: the shop, the insurer, the electrician. Free text.
  from_name text,
  dated date,
  -- What was paid, as printed. Not a figure anything adds up.
  amount numeric constraint documents_amount check (amount is null or amount >= 0),
  -- The day a warranty ends, a policy renews or a certificate expires.
  ends_on date,
  notes text,
  photo_paths text[] not null default '{}',
  document_paths text[] not null default '{}',
  whole_house boolean not null default false,
  created_by uuid references home.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references home.profiles(id),
  -- A note needs no file; anything else is one.
  constraint documents_has_something check (
    cardinality(photo_paths) + cardinality(document_paths) > 0 or nullif(btrim(notes), '') is not null
  )
);

create index documents_property_idx on home.documents (property_id);

create table home.document_things (
  document_id uuid not null references home.documents(id) on delete cascade,
  thing_id uuid not null references home.things(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (document_id, thing_id)
);

create index document_things_thing_idx on home.document_things (thing_id);

alter table home.documents enable row level security;
alter table home.document_things enable row level security;

-- No write policies: the functions below are the way in.
create policy documents_read on home.documents for select
  using (home.is_property_member(property_id));

create policy document_things_read on home.document_things for select using (
  exists (
    select 1 from home.documents d
    where d.id = document_things.document_id and home.is_property_member(d.property_id)
  )
);

grant select on home.documents to authenticated;
grant select on home.document_things to authenticated;

-- ---------------------------------------------------------------- the checks

/*
 * Every key must be in this household's own folder. Storage decides who can
 * read a file; this stops a row naming somebody else's, which would list a
 * file nobody here can open.
 */
create function home.require_household_files(p_household_id uuid, p_paths text[])
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if exists (
    select 1 from unnest(coalesce(p_paths, '{}')) k(path)
    where nullif(btrim(k.path), '') is null
       or split_part(k.path, '/', 1) <> p_household_id::text
  ) then
    raise exception 'That file is not in this household';
  end if;
end;
$$;

revoke execute on function home.require_household_files(uuid, text[]) from public, anon, authenticated;

-- Replaces what a document is for. Called by the two functions below, which
-- have already checked the caller.
create function home.write_document_for(p_document_id uuid, p_property_id uuid, p_thing_ids uuid[])
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_wanted uuid[] := coalesce(p_thing_ids, '{}');
begin
  if exists (
    select 1 from unnest(v_wanted) w(id)
    left join home.things t on t.id = w.id
    where t.id is null or t.property_id is distinct from p_property_id
  ) then
    raise exception 'Those are not all recorded at this place';
  end if;

  delete from home.document_things d
  where d.document_id = p_document_id and not (d.thing_id = any(v_wanted));

  insert into home.document_things (document_id, thing_id)
  select p_document_id, w.id from unnest(v_wanted) w(id)
  on conflict do nothing;
end;
$$;

revoke execute on function home.write_document_for(uuid, uuid, uuid[]) from public, anon, authenticated;

-- ---------------------------------------------------------------- the writes

/*
 * One call carries the files, the details and what it is for, so a document is
 * never half made. `p_from_thing_id` is giving details to a file already
 * attached to an item: its keys leave the item's own lists here.
 */
create function home.create_document(
  p_property_id uuid,
  p_name text,
  p_kind text default 'other',
  p_from_name text default null,
  p_dated date default null,
  p_amount numeric default null,
  p_ends_on date default null,
  p_notes text default null,
  p_photo_paths text[] default '{}',
  p_document_paths text[] default '{}',
  p_whole_house boolean default false,
  p_thing_ids uuid[] default '{}',
  p_from_thing_id uuid default null
)
returns home.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household uuid;
  v_photos text[] := coalesce(p_photo_paths, '{}');
  v_files text[] := coalesce(p_document_paths, '{}');
  v_row home.documents;
begin
  perform home.require_property_member(p_property_id);
  select household_id into v_household from home.properties where id = p_property_id;

  if nullif(btrim(coalesce(p_name, '')), '') is null then
    raise exception 'Give the document a name';
  end if;
  if char_length(btrim(p_name)) > 120 then
    raise exception 'That name is too long — 120 letters is the most';
  end if;
  if cardinality(v_photos) + cardinality(v_files) = 0 and nullif(btrim(coalesce(p_notes, '')), '') is null then
    raise exception 'Add a photo, a file or a note first';
  end if;
  perform home.require_household_files(v_household, v_photos || v_files);

  if p_from_thing_id is not null then
    update home.things t
    set photo_paths = array(
          select k.path from unnest(t.photo_paths) with ordinality k(path, n)
          where not (k.path = any(v_photos)) order by k.n),
        document_paths = array(
          select k.path from unnest(t.document_paths) with ordinality k(path, n)
          where not (k.path = any(v_files)) order by k.n),
        updated_at = now(), updated_by = auth.uid()
    where t.id = p_from_thing_id
      and t.property_id = p_property_id
      and v_photos <@ t.photo_paths
      and v_files <@ t.document_paths;
    -- Moved already, by the other phone: a second document over one file would
    -- let either one's delete take the file from under the other.
    if not found then
      raise exception 'That file has moved — open the page again';
    end if;
  end if;

  insert into home.documents (
    household_id, property_id, kind, name, from_name, dated, amount, ends_on, notes,
    photo_paths, document_paths, whole_house, created_by, updated_by
  ) values (
    v_household, p_property_id, coalesce(p_kind, 'other'), btrim(p_name),
    nullif(btrim(coalesce(p_from_name, '')), ''), p_dated, p_amount, p_ends_on,
    nullif(btrim(coalesce(p_notes, '')), ''),
    v_photos, v_files, coalesce(p_whole_house, false), auth.uid(), auth.uid()
  ) returning * into v_row;

  perform home.write_document_for(v_row.id, p_property_id, p_thing_ids);
  return v_row;
end;
$$;

revoke execute on function home.create_document(uuid, text, text, text, date, numeric, date, text, text[], text[], boolean, uuid[], uuid) from public, anon;
grant execute on function home.create_document(uuid, text, text, text, date, numeric, date, text, text[], text[], boolean, uuid[], uuid) to authenticated;

-- The details, as one form. Every box is sent, so an emptied one clears.
create function home.update_document(
  p_document_id uuid,
  p_name text,
  p_kind text,
  p_from_name text,
  p_dated date,
  p_amount numeric,
  p_ends_on date,
  p_notes text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_property uuid;
begin
  select property_id into v_property from home.documents where id = p_document_id;
  if v_property is null or not home.is_property_member(v_property) then
    raise exception 'That document no longer exists';
  end if;
  if nullif(btrim(coalesce(p_name, '')), '') is null then
    raise exception 'Give the document a name';
  end if;
  if char_length(btrim(p_name)) > 120 then
    raise exception 'That name is too long — 120 letters is the most';
  end if;
  if nullif(btrim(coalesce(p_notes, '')), '') is null and exists (
    select 1 from home.documents d
    where d.id = p_document_id and cardinality(d.photo_paths) + cardinality(d.document_paths) = 0
  ) then
    raise exception 'The note is all this has. Delete it instead';
  end if;

  update home.documents
  set name = btrim(p_name), kind = coalesce(p_kind, 'other'),
      from_name = nullif(btrim(coalesce(p_from_name, '')), ''),
      dated = p_dated, amount = p_amount, ends_on = p_ends_on,
      notes = nullif(btrim(coalesce(p_notes, '')), ''),
      updated_at = now(), updated_by = auth.uid()
  where id = p_document_id;
end;
$$;

revoke execute on function home.update_document(uuid, text, text, text, date, numeric, date, text) from public, anon;
grant execute on function home.update_document(uuid, text, text, text, date, numeric, date, text) to authenticated;

-- What it is for, as the whole answer: some items, the whole house, or neither.
create function home.set_document_for(p_document_id uuid, p_whole_house boolean, p_thing_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_property uuid;
begin
  select property_id into v_property from home.documents where id = p_document_id;
  if v_property is null or not home.is_property_member(v_property) then
    raise exception 'That document no longer exists';
  end if;
  perform home.write_document_for(p_document_id, v_property, p_thing_ids);
  update home.documents
  set whole_house = coalesce(p_whole_house, false), updated_at = now(), updated_by = auth.uid()
  where id = p_document_id;
end;
$$;

revoke execute on function home.set_document_for(uuid, boolean, uuid[]) from public, anon;
grant execute on function home.set_document_for(uuid, boolean, uuid[]) to authenticated;

-- Answers with the keys it orphaned, for the client to clear, as
-- `delete_property` does: SQL cannot delete from storage.
create function home.delete_document(p_document_id uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row home.documents;
begin
  select * into v_row from home.documents where id = p_document_id;
  if v_row.id is null or not home.is_property_member(v_row.property_id) then
    raise exception 'That document no longer exists';
  end if;
  delete from home.documents where id = p_document_id;
  return v_row.photo_paths || v_row.document_paths;
end;
$$;

revoke execute on function home.delete_document(uuid) from public, anon;
grant execute on function home.delete_document(uuid) to authenticated;

-- ---------------------------------------------------------------- the read

create view home.documents_with_details with (security_invoker = true) as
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
  ), '[]'::jsonb) as things
from home.documents d;

revoke all on home.documents_with_details from public, anon;
grant select on home.documents_with_details to authenticated;

-- ---------------------------------------------------------------- the files

-- As `20260914160000` left it, plus the documents': deleting a place, a
-- household or an account clears these too.
create or replace function home.property_file_paths(p_property_id uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct path), '{}')
  from (
    select unnest(s.photo_paths) as path
    from home.snags s where s.property_id = p_property_id
    union all
    select unnest(t.photo_paths)
    from home.things t where t.property_id = p_property_id
    union all
    select unnest(t.document_paths)
    from home.things t where t.property_id = p_property_id
    union all
    select unnest(d.photo_paths || d.document_paths)
    from home.documents d where d.property_id = p_property_id
  ) keys
  where nullif(btrim(path), '') is not null;
$$;

revoke execute on function home.property_file_paths(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- the export
--
-- As `20261101090000` left it, plus the two tables above.

create or replace function home.export_my_data()
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $function$
declare
  -- table name, columns left out
  v_tables constant text[][] := array[
    ['profiles', ''],
    ['households', ''],
    ['household_members', ''],
    ['properties', ''],
    ['property_members', ''],
    ['locations', ''],
    ['snags', ''],
    ['comments', ''],
    ['snag_things', ''],
    ['bought_parts', ''],
    ['snag_advice', ''],
    ['things', ''],
    ['thing_uses', ''],
    ['documents', ''],
    ['document_things', ''],
    ['absent_things', ''],
    ['label_readings', ''],
    ['product_lookups', ''],
    ['file_tags', ''],
    ['projects', 'inbox_token'],
    ['project_elements', ''],
    ['project_items', ''],
    ['project_quotes', ''],
    ['project_quote_lines', ''],
    ['project_quote_rooms', ''],
    ['project_payments', ''],
    ['project_expected_costs', ''],
    ['project_expected_cost_lines', ''],
    ['project_milestones', ''],
    ['project_overrides', ''],
    ['kept_price_pairs', ''],
    ['invoice_reviews', ''],
    ['invitations', 'token'],
    ['support_requests', ''],
    ['support_messages', '']
  ];
  v_out jsonb;
  v_rows jsonb;
  i int;
begin
  if auth.uid() is null then
    raise exception 'Sign in to download your data'
      using errcode = '42501';
  end if;

  v_out := jsonb_build_object(
    'exported_at', now(),
    'account', jsonb_build_object(
      'id', auth.uid(),
      'email', auth.jwt() ->> 'email'
    ),
    'about', 'Everything Snag holds that this account can see: your profile, '
      || 'the households and places you are on, and what is recorded there. '
      || 'Photos and documents are listed by name; open them in the app.'
  );

  for i in 1 .. array_length(v_tables, 1) loop
    execute format(
      'select coalesce(jsonb_agg(to_jsonb(t) - %L), ''[]''::jsonb) from home.%I t',
      v_tables[i][2], v_tables[i][1]
    ) into v_rows;
    v_out := v_out || jsonb_build_object(v_tables[i][1], v_rows);
  end loop;

  return v_out;
end;
$function$;
