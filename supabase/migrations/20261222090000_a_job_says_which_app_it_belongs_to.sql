-- A job says which app it belongs to.
--
-- Snag is three apps over one database: issues, the house record and its
-- upkeep, and renovations. A one-off job (a broken toilet seat) belongs to
-- Issues and a repeating one (the heat pump filter) to Home, and both are rows
-- in `home.snags`, because they are the same thing in every way but that.
--
-- **Stored, not read off `repeat_days`.** Stopping a repeat clears that column,
-- so a job whose kind was "does it repeat" would leave Home the moment somebody
-- stopped doing it and turn up in Issues' finished list, in an app that never
-- held it.
--
-- **One writer: a trigger that only ever says upkeep.** A row that repeats is
-- upkeep and stays upkeep. No function takes the kind as an argument, so no
-- signature changes, the app already installed goes on working, and no client
-- can file a job into the wrong app by leaving an argument out.

do $$ begin
  create type home.snag_kind as enum ('issue', 'upkeep');
exception when duplicate_object then null;
end $$;

alter table home.snags add column if not exists kind home.snag_kind not null default 'issue';

create or replace function home.snag_kind_from_repeat()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.repeat_days is not null then
    new.kind := 'upkeep';
  end if;
  return new;
end;
$$;

-- Called by the trigger, never by a person.
revoke all on function home.snag_kind_from_repeat() from public, anon, authenticated;

drop trigger if exists snags_kind_from_repeat on home.snags;
create trigger snags_kind_from_repeat
  before insert or update of repeat_days on home.snags
  for each row execute function home.snag_kind_from_repeat();

update home.snags set kind = 'upkeep' where repeat_days is not null and kind <> 'upkeep';

-- Every list asks for one place and one kind.
create index if not exists snags_property_kind_idx on home.snags (property_id, kind);

-- The view, restated column by column with `kind` at the end. **The
-- `with (security_invoker = true)` is not optional**: a replace without it
-- resets the option and the view stops asking RLS anything.
create or replace view home.snags_with_details with (security_invoker = true) as
 SELECT s.id,
    s.reference,
    s.household_id,
    s.property_id,
    s.room,
    s.photo_paths,
    s.description,
    s.status,
    s.priority,
    s.parts,
    s.due_at,
    s.repeat_days,
    s.assignee_id,
    s.thing_id,
    s.project_id,
    s.reporter_id,
    s.created_at,
    s.updated_at,
    s.updated_by,
    s.last_done_at,
    s.done_at,
    COALESCE(( SELECT array_agg(t.i ORDER BY t.ordinality) AS array_agg
           FROM unnest(s.parts) WITH ORDINALITY t(i, ordinality)
          WHERE (EXISTS ( SELECT 1
                   FROM home.bought_parts b
                  WHERE b.snag_id = s.id AND b.item = t.i))), '{}'::text[]) AS bought,
    (EXISTS ( SELECT 1
           FROM unnest(s.parts) i(i)
          WHERE NOT (EXISTS ( SELECT 1
                   FROM home.bought_parts b
                  WHERE b.snag_id = s.id AND b.item = i.i)))) AS needs_parts,
    p.name AS property_name,
    reporter.display_name AS reporter_name,
    assignee.display_name AS assignee_name,
    thing.name AS thing_name,
    thing.make AS thing_make,
    thing.model AS thing_model,
    project.name AS project_name,
    ( SELECT count(*) AS count
           FROM home.comments c
          WHERE c.snag_id = s.id) AS comment_count,
    s.project_item_id,
    item.name AS project_item_name,
    element.name AS project_element_name,
    -- What the job is about, whole, so the card can draw itself without a
    -- second round trip per row. Ordered by name because the card is read
    -- rather than ranked, and `'[]'` rather than null because a caller
    -- defaulting a null is a caller that can forget to.
    COALESCE(( SELECT jsonb_agg(jsonb_build_object(
                   'id', lt.id, 'name', lt.name, 'room', lt.room,
                   'make', lt.make, 'model', lt.model, 'kind', lt.kind,
                   'serviced_by', NULLIF(btrim(lt.spec ->> 'servicedBy'), ''))
                 ORDER BY lt.name)
           FROM home.snag_things st
           JOIN home.things lt ON lt.id = st.thing_id
          WHERE st.snag_id = s.id), '[]'::jsonb) AS linked_things,
    -- Appended: `create or replace view` can only add columns at the end.
    s.kind
   FROM home.snags s
     JOIN home.properties p ON p.id = s.property_id
     JOIN home.profiles reporter ON reporter.id = s.reporter_id
     LEFT JOIN home.profiles assignee ON assignee.id = s.assignee_id
     LEFT JOIN home.things thing ON thing.id = s.thing_id
     LEFT JOIN home.projects project ON project.id = s.project_id
     LEFT JOIN home.project_items item ON item.id = s.project_item_id
     LEFT JOIN home.project_elements element ON element.id = item.element_id;

notify pgrst, 'reload schema';
