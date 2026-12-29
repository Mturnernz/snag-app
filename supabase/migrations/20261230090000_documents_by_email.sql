-- ============================================================================
-- A receipt can be emailed in, and it waits under To sort.
-- ============================================================================
--
-- `20260924090000` gave a project an address for its bills. This gives a home
-- one for its documents, on the same domain and through the same function
-- (`inbound-bill`), and by the same rules: the token names the home, and only
-- somebody on that home, writing from the address they sign in with, is
-- accepted. A leaked address lets nobody else put anything in front of anyone,
-- and `rotate_document_inbox` changes it all the same.
--
-- What arrives is an ordinary row in `home.documents`, about nothing yet, which
-- is what *To sort* already lists. No second waiting room and no new screen.
--
-- Additive: no column, view or function the installed apps call changes shape.

create table home.document_inboxes (
  property_id uuid primary key references home.properties(id) on delete cascade,
  token text not null unique,
  created_at timestamptz not null default now()
);

-- No policies: the token is a way in, so it is only ever handed out by the
-- function below. Not in the export either, for the reason a project's is not.
alter table home.document_inboxes enable row level security;
revoke all on home.document_inboxes from public, anon, authenticated;

-- Which email a document came from, so a webhook sent twice files it once.
alter table home.documents
  add column source_ref text,
  add column source_part integer;
create unique index documents_one_per_email_part
  on home.documents (property_id, source_ref, source_part) where source_ref is not null;

-- ------------------------------------------------------------------ the address

create function home.document_inbox_token(p_property_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text;
begin
  perform home.require_property_member(p_property_id);
  -- Two phones asking at once get the one address.
  insert into home.document_inboxes (property_id, token)
  values (p_property_id, substr(replace(gen_random_uuid()::text, '-', ''), 1, 16))
  on conflict (property_id) do nothing;
  select token into v_token from home.document_inboxes where property_id = p_property_id;
  return v_token;
end;
$$;

revoke execute on function home.document_inbox_token(uuid) from public, anon;
grant execute on function home.document_inbox_token(uuid) to authenticated;

-- A new address, and the old one stops working.
create function home.rotate_document_inbox(p_property_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text := substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);
begin
  perform home.require_property_member(p_property_id);
  insert into home.document_inboxes (property_id, token) values (p_property_id, v_token)
  on conflict (property_id) do update set token = excluded.token, created_at = now();
  return v_token;
end;
$$;

revoke execute on function home.rotate_document_inbox(uuid) from public, anon;
grant execute on function home.rotate_document_inbox(uuid) to authenticated;

-- --------------------------------------------------------- the function's side

/*
 * No row for an unknown token; a null sender for somebody not on that home.
 * `room_today` is how many more this household can be sent today, read before
 * any paper is: the key that reads them is the operator's.
 */
create function home.document_inbox_for(p_token text, p_from text)
returns table (property_id uuid, household_id uuid, sender_id uuid, room_today integer)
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
    greatest(0, 50 - (
      select count(*) from home.documents d
      where d.household_id = p.household_id and d.source_ref is not null and d.created_at >= current_date
    ))::integer
  from home.document_inboxes i
  join home.properties p on p.id = i.property_id
  where i.token = lower(btrim(p_token));
$$;

revoke execute on function home.document_inbox_for(text, text) from public, anon, authenticated;
grant execute on function home.document_inbox_for(text, text) to service_role;

/*
 * One document from one part of an email. The same part sent again is refused
 * quietly (null), and so is anything past the day's fifty: either way the
 * caller is told nothing points at the file it stored, and clears it.
 */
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
  p_document_paths text[] default '{}'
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
      where d.household_id = v_household and d.source_ref is not null and d.created_at >= current_date) >= 50 then
    return null;
  end if;

  insert into home.documents (
    household_id, property_id, kind, name, from_name, dated, amount, ends_on, notes,
    photo_paths, document_paths, source_ref, source_part, created_by, updated_by
  ) values (
    v_household, p_property_id, coalesce(p_kind, 'other'),
    coalesce(nullif(btrim(left(coalesce(p_name, ''), 120)), ''), 'Emailed document'),
    nullif(btrim(coalesce(p_from_name, '')), ''), p_dated, p_amount, p_ends_on,
    nullif(btrim(coalesce(p_notes, '')), ''),
    coalesce(p_photo_paths, '{}'), coalesce(p_document_paths, '{}'),
    btrim(p_source_ref), p_source_part, p_sender_id, p_sender_id
  )
  on conflict (property_id, source_ref, source_part) where source_ref is not null do nothing
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function home.file_emailed_document(uuid, uuid, text, integer, text, text, text, date, numeric, date, text, text[], text[])
  from public, anon, authenticated;
grant execute on function home.file_emailed_document(uuid, uuid, text, integer, text, text, text, date, numeric, date, text, text[], text[])
  to service_role;
