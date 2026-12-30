-- ============================================================================
-- Plans and reports are kinds of their own, and a document can be private.
-- ============================================================================
--
-- A renovation's papers had nowhere to go: its drawings, surveys and drain
-- plans fell under Council, and an inspection or a drain survey under
-- Certificate or Other. They are what the next builder asks for first.
--
-- `private` is about sharing, never about who in the home can see it. Share
-- records with Whole house chosen sends every whole-house document, and a
-- purchase price or an insurance policy is not for a buyer. Everybody on the
-- home still opens it.
--
-- The app already installed works unchanged: it sends neither new argument,
-- reads an unknown kind as Other, and `update_document` without `p_private`
-- leaves the answer alone. Both functions are dropped first, because a new
-- argument list beside the old one would be two functions PostgREST cannot
-- choose between.

alter table home.documents drop constraint documents_kind;
alter table home.documents add constraint documents_kind check (
  kind in ('receipt', 'warranty', 'manual', 'certificate', 'report', 'plan', 'insurance', 'council', 'ownership', 'note', 'other')
);
alter table home.documents add column private boolean not null default false;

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
  d.private
from home.documents d;

drop function home.create_document(uuid, text, text, text, date, numeric, date, text, text[], text[], boolean, uuid[], uuid);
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
  p_private boolean default false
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
  return v_row;
end;
$$;

revoke execute on function home.create_document(uuid, text, text, text, date, numeric, date, text, text[], text[], boolean, uuid[], uuid, boolean) from public, anon;
grant execute on function home.create_document(uuid, text, text, text, date, numeric, date, text, text[], text[], boolean, uuid[], uuid, boolean) to authenticated;

drop function home.update_document(uuid, text, text, text, date, numeric, date, text);
create function home.update_document(
  p_document_id uuid,
  p_name text,
  p_kind text,
  p_from_name text,
  p_dated date,
  p_amount numeric,
  p_ends_on date,
  p_notes text,
  p_private boolean default null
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
      private = coalesce(p_private, private),
      updated_at = now(), updated_by = auth.uid()
  where id = p_document_id;
end;
$$;

revoke execute on function home.update_document(uuid, text, text, text, date, numeric, date, text, boolean) from public, anon;
grant execute on function home.update_document(uuid, text, text, text, date, numeric, date, text, boolean) to authenticated;

notify pgrst, 'reload schema';
