-- ============================================================================
-- A document can be for a renovation, and an invoice saved there counts.
-- ============================================================================
--
-- Snag Home shows a home's renovations: what has been invoiced, the papers and
-- what went in. The renovations are `home.projects`, as Snag Projects has them,
-- so an invoice added here has to land in the same total or one job would have
-- two.
--
-- - **The document is the record and the invoice follows it.** A receipt or
--   invoice that is for a renovation and has an amount gets one row in
--   `home.project_quotes`, kept in step by a trigger. Every rollup already
--   reads that table, so not one money view changes.
-- - **The file stays on the document.** The invoice carries no paths, or
--   deleting either would take the file from under the other.
-- - **Paid is a payment**, never a flag: `set_invoice_paid` records what is
--   still owing, with no date, because nobody was asked for one.
--
-- Additive: no column, view or function the installed apps call changes shape.

alter table home.documents
  add column project_id uuid references home.projects(id) on delete set null,
  add column quote_id uuid references home.project_quotes(id) on delete set null;

create index documents_project_idx on home.documents (project_id) where project_id is not null;
create unique index documents_quote_idx on home.documents (quote_id) where quote_id is not null;

-- After, not before: deleting the invoice clears `quote_id` on this same row,
-- which a before trigger would find already being written.
create function home.document_invoice_sync()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_want boolean;
  v_id uuid;
begin
  if tg_op = 'DELETE' then
    delete from home.project_quotes where id = old.quote_id;
    return null;
  end if;

  v_want := new.project_id is not null and new.kind = 'receipt' and new.amount is not null;

  if not v_want then
    delete from home.project_quotes where id = new.quote_id;
    return null;
  end if;

  if new.quote_id is null then
    insert into home.project_quotes (
      project_id, supplier, detail, amount, amount_incl_gst, kind, status, dated, created_by
    ) values (
      new.project_id, nullif(btrim(left(btrim(new.from_name), 80)), ''), left(btrim(new.name), 200),
      new.amount, true, 'invoice', 'tbc', new.dated, auth.uid()
    ) returning id into v_id;
    update home.documents set quote_id = v_id where id = new.id;
    return null;
  end if;

  -- The one payment that paid it in full goes on paying it in full.
  if new.amount is distinct from old.amount then
    update home.project_payments p set amount = new.amount
    where p.quote_id = new.quote_id and p.amount = old.amount and p.amount_incl_gst
      and (select count(*) from home.project_payments o where o.quote_id = new.quote_id) = 1;
  end if;

  -- Only what changed here, so a correction made in Snag Projects stands.
  update home.project_quotes q set
    supplier = case when new.from_name is distinct from old.from_name
      then nullif(btrim(left(btrim(new.from_name), 80)), '') else q.supplier end,
    detail = case when new.name is distinct from old.name then left(btrim(new.name), 200) else q.detail end,
    amount = case when new.amount is distinct from old.amount then new.amount else q.amount end,
    amount_incl_gst = case when new.amount is distinct from old.amount then true else q.amount_incl_gst end,
    dated = case when new.dated is distinct from old.dated then new.dated else q.dated end,
    updated_at = now()
  where q.id = new.quote_id;

  if new.project_id is distinct from old.project_id then
    delete from home.project_quote_rooms where quote_id = new.quote_id;
    update home.project_quotes set project_id = new.project_id, element_id = null, item_id = null,
      against_quote_id = null, billed_through_id = null, settles_milestone_id = null
    where id = new.quote_id;
  end if;
  return null;
end;
$$;

revoke execute on function home.document_invoice_sync() from public, anon, authenticated;

create trigger documents_invoice_sync
  after insert or update of project_id, kind, name, from_name, dated, amount on home.documents
  for each row execute function home.document_invoice_sync();
create trigger documents_invoice_gone
  after delete on home.documents
  for each row when (old.quote_id is not null) execute function home.document_invoice_sync();

-- ---------------------------------------------------------------- the writes

-- `p_paid` false takes back only what this app recorded: a payment somebody
-- dated, or gave a reference or a file, is Snag Projects' to change.
create function home.set_invoice_paid(p_quote_id uuid, p_paid boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row home.project_quotes;
  v_owing numeric;
begin
  select * into v_row from home.project_quotes where id = p_quote_id for update;
  if v_row.id is null or not home.is_property_member(home.project_property(v_row.reach_project_id)) then
    raise exception 'That invoice no longer exists';
  end if;
  if v_row.kind <> 'invoice' then
    raise exception 'That is a quote, so there is nothing to pay yet';
  end if;

  if coalesce(p_paid, false) then
    if v_row.amount is null then
      raise exception 'Enter the amount first';
    end if;
    select home.incl_gst(v_row.amount, v_row.amount_incl_gst) - coalesce(sum(home.incl_gst(p.amount, p.amount_incl_gst)), 0)
      into v_owing from home.project_payments p where p.quote_id = p_quote_id;
    if v_owing > 0 then
      insert into home.project_payments (quote_id, amount, amount_incl_gst, created_by)
      values (p_quote_id, v_owing, true, auth.uid());
    end if;
    return;
  end if;

  delete from home.project_payments p
  where p.quote_id = p_quote_id and p.paid_on is null and p.reference is null and p.notes is null
    and cardinality(p.photo_paths) + cardinality(p.document_paths) = 0;
  if exists (select 1 from home.project_payments p where p.quote_id = p_quote_id) then
    raise exception 'This has payments with dates or references. Change those in Snag Projects';
  end if;
end;
$$;

revoke execute on function home.set_invoice_paid(uuid, boolean) from public, anon;
grant execute on function home.set_invoice_paid(uuid, boolean) to authenticated;

-- Null takes it off. `p_paid` true is an invoice already paid when it was added.
create function home.set_document_project(p_document_id uuid, p_project_id uuid, p_paid boolean default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_property uuid;
  v_quote uuid;
begin
  select property_id into v_property from home.documents where id = p_document_id;
  if v_property is null or not home.is_property_member(v_property) then
    raise exception 'That document no longer exists';
  end if;
  if p_project_id is not null and home.project_property(p_project_id) is distinct from v_property then
    raise exception 'That renovation is not at this place';
  end if;
  update home.documents
  set project_id = p_project_id, updated_at = now(), updated_by = auth.uid()
  where id = p_document_id;
  select quote_id into v_quote from home.documents where id = p_document_id;
  if p_paid and v_quote is not null then
    perform home.set_invoice_paid(v_quote, true);
  end if;
end;
$$;

revoke execute on function home.set_document_project(uuid, uuid, boolean) from public, anon;
grant execute on function home.set_document_project(uuid, uuid, boolean) to authenticated;

-- ---------------------------------------------------------------- the read

-- As `20270102090000` left it, plus the last three.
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
  d.emailed_state, d.suggested,
  d.project_id, d.quote_id,
  (select p.name from home.projects p where p.id = d.project_id) as project_name
from home.documents d;

revoke all on home.documents_with_details from public, anon;
grant select on home.documents_with_details to authenticated;
