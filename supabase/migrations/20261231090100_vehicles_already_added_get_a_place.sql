-- The boats, cars and caravans already recorded inside a home move to a place
-- of their own (20261231090000).
--
-- **Nobody loses one.** Everybody on the home it was in is on the new place,
-- with the role they had, because they could all see it yesterday. Taking
-- somebody off is theirs to do, on its page.
--
-- What goes with it: its parts, its facts, and the dates and documents that are
-- about it and nothing else. **One with a file, or with a date or a document it
-- shares with something else, is left where it is** and goes on working there:
-- a file's folder is its household's id, which SQL cannot move, and a shared
-- paper cannot be in two places. Run again later, this moves nothing twice.
do $$
declare
  v_old home.things;
  v_about uuid[];
  v_jobs uuid[];
  v_papers uuid[];
  v_household uuid;
  v_property uuid;
begin
  for v_old in
    select t.* from home.things t join home.properties p on p.id = t.property_id
    where t.spec ->> 'role' = 'vehicle' and p.kind = 'home'
    order by t.created_at
  loop
    v_about := array(
      select t.id from home.things t
      where t.id = v_old.id
         or (t.property_id = v_old.property_id and t.spec ->> 'vehicle' = v_old.id::text));
    v_jobs := array(
      select s.id from home.snags s
      where s.thing_id = any(v_about)
         or exists (select 1 from home.snag_things l where l.snag_id = s.id and l.thing_id = any(v_about)));
    v_papers := array(
      select distinct l.document_id from home.document_things l where l.thing_id = any(v_about));

    if exists (select 1 from home.things t where t.id = any(v_about)
                 and cardinality(t.photo_paths) + cardinality(t.document_paths) > 0)
       or exists (select 1 from home.snags s where s.id = any(v_jobs)
                 and (cardinality(s.photo_paths) > 0 or s.project_id is not null
                      or not coalesce(s.thing_id = any(v_about), true)))
       or exists (select 1 from home.documents d where d.id = any(v_papers)
                 and (d.whole_house or cardinality(d.photo_paths) + cardinality(d.document_paths) > 0))
       or exists (select 1 from home.snag_things l where l.snag_id = any(v_jobs) and l.thing_id <> all(v_about))
       or exists (select 1 from home.document_things l where l.document_id = any(v_papers) and l.thing_id <> all(v_about))
       or exists (select 1 from home.thing_uses u
                 where (u.thing_id = any(v_about)) <> (u.consumable_id = any(v_about)))
    then
      raise notice 'left where it is: %', v_old.id;
      continue;
    end if;

    insert into home.households (name) values (coalesce(v_old.name, v_old.model, 'Vehicle'))
    returning id into v_household;
    insert into home.properties (household_id, name, kind)
    values (v_household, coalesce(v_old.name, v_old.model, 'Vehicle'),
            case v_old.spec ->> 'type' when 'boat' then 'boat' else 'vehicle' end)
    returning id into v_property;

    insert into home.property_members (property_id, profile_id, role)
    select v_property, m.profile_id, m.role
    from home.property_members m where m.property_id = v_old.property_id;
    -- An owner of the place is an owner of a household that is only that place.
    insert into home.household_members (household_id, profile_id, role)
    select v_household, m.profile_id, m.role
    from home.property_members m where m.property_id = v_property;

    perform home.seed_locations(v_property);

    update home.things t set household_id = v_household, property_id = v_property,
      spec = case when t.id = v_old.id then t.spec || '{"own": "yes"}'::jsonb else t.spec end
    where t.id = any(v_about);
    update home.snags s set household_id = v_household, property_id = v_property where s.id = any(v_jobs);
    update home.bought_parts b set household_id = v_household where b.snag_id = any(v_jobs);
    update home.snag_advice a set household_id = v_household where a.snag_id = any(v_jobs);
    update home.support_requests r set household_id = v_household, property_id = v_property where r.snag_id = any(v_jobs);
    update home.documents d set household_id = v_household, property_id = v_property where d.id = any(v_papers);
  end loop;
end;
$$;
