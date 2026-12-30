-- ============================================================================
-- A document can be about rooms.
-- ============================================================================
--
-- It could be about items, or the whole house. Waterproofing is about a
-- bathroom and a laundry and no item in either, so it was filed under the whole
-- house and missing from both rooms.
--
-- `home.document_rooms` is `document_things` one noun over: many rooms to a
-- document, replaced as one set. It points at the room itself rather than its
-- name, so a rename follows without being told. Removing a room drops the link
-- and keeps the document. A document may be about rooms and items at once.
--
-- The app already installed works unchanged: it sends no rooms, and a null
-- `p_location_ids` on `set_document_for` leaves them alone. Both functions are
-- dropped first, because a second argument list beside the first would be two
-- functions PostgREST cannot choose between.

create table home.document_rooms (
  document_id uuid not null references home.documents(id) on delete cascade,
  location_id uuid not null references home.locations(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (document_id, location_id)
);

create index document_rooms_location_idx on home.document_rooms (location_id);

alter table home.document_rooms enable row level security;

-- No write policies: the functions below are the way in.
create policy document_rooms_read on home.document_rooms for select using (
  exists (
    select 1 from home.documents d
    where d.id = document_rooms.document_id and home.is_property_member(d.property_id)
  )
);

grant select on home.document_rooms to authenticated;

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
  ), '[]'::jsonb) as rooms
from home.documents d;

-- Replaces the rooms a document is about. Called by the two functions below,
-- which have already checked the caller.
create function home.write_document_rooms(p_document_id uuid, p_property_id uuid, p_location_ids uuid[])
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_wanted uuid[] := coalesce(p_location_ids, '{}');
begin
  if exists (
    select 1 from unnest(v_wanted) w(id)
    left join home.locations l on l.id = w.id
    where l.id is null or l.property_id is distinct from p_property_id
  ) then
    raise exception 'Those are not all rooms at this place';
  end if;

  delete from home.document_rooms r
  where r.document_id = p_document_id and not (r.location_id = any(v_wanted));

  insert into home.document_rooms (document_id, location_id)
  select p_document_id, w.id from unnest(v_wanted) w(id)
  on conflict do nothing;
end;
$$;

revoke execute on function home.write_document_rooms(uuid, uuid, uuid[]) from public, anon, authenticated;

drop function home.create_document(uuid, text, text, text, date, numeric, date, text, text[], text[], boolean, uuid[], uuid, boolean);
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
  p_from_thing_id uuid default null,
  p_private boolean default false,
  p_location_ids uuid[] default '{}'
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
    photo_paths, document_paths, whole_house, private, created_by, updated_by
  ) values (
    v_household, p_property_id, coalesce(p_kind, 'other'), btrim(p_name),
    nullif(btrim(coalesce(p_from_name, '')), ''), p_dated, p_amount, p_ends_on,
    nullif(btrim(coalesce(p_notes, '')), ''),
    v_photos, v_files, coalesce(p_whole_house, false), coalesce(p_private, false), auth.uid(), auth.uid()
  ) returning * into v_row;

  perform home.write_document_for(v_row.id, p_property_id, p_thing_ids);
  perform home.write_document_rooms(v_row.id, p_property_id, p_location_ids);
  return v_row;
end;
$$;

revoke execute on function home.create_document(uuid, text, text, text, date, numeric, date, text, text[], text[], boolean, uuid[], uuid, boolean, uuid[]) from public, anon;
grant execute on function home.create_document(uuid, text, text, text, date, numeric, date, text, text[], text[], boolean, uuid[], uuid, boolean, uuid[]) to authenticated;

-- What it is for, as the whole answer: rooms, items, the whole house, or none.
drop function home.set_document_for(uuid, boolean, uuid[]);
create function home.set_document_for(p_document_id uuid, p_whole_house boolean, p_thing_ids uuid[], p_location_ids uuid[] default null)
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
  -- Null is an app that does not know about rooms: they stay as they are.
  if p_location_ids is not null then
    perform home.write_document_rooms(p_document_id, v_property, p_location_ids);
  end if;
  update home.documents
  set whole_house = coalesce(p_whole_house, false), updated_at = now(), updated_by = auth.uid()
  where id = p_document_id;
end;
$$;

revoke execute on function home.set_document_for(uuid, boolean, uuid[], uuid[]) from public, anon;
grant execute on function home.set_document_for(uuid, boolean, uuid[], uuid[]) to authenticated;

-- The export, as `20261229090000` left it, plus the table above.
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
    ['document_rooms', ''],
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

notify pgrst, 'reload schema';
