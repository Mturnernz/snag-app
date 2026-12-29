import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import {
  describeDue, houseRooms, roomAlreadyHere, roomsToOffer, searchDocuments, searchThings, snagHeadline, swatchColour, type HouseRoom,
} from '@snag/supabase-queries';
import AddRoomSheet from '@snag/app-core/components/AddRoomSheet';
import EmptyState from '@snag/app-core/components/EmptyState';
import Icon from '@snag/app-core/components/Icon';
import Sheet from '@snag/app-core/components/Sheet';
import { Text, TextInput } from '@snag/app-core/components/Text';
import { Colors, MIN_TOUCH_TARGET, Typography } from '@snag/app-core/constants/theme';
import { useCreateRoom } from '@snag/app-core/hooks/useCreateRoom';
import { useEdgeInsets } from '@snag/app-core/hooks/useEdgeInsets';
import { useFirstCapture } from '@snag/app-core/hooks/useFirstCapture';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { useOnReturn } from '@snag/app-core/hooks/useOnReturn';
import { useToast } from '@snag/app-core/hooks/useToast';
import { RETURN_RELOAD_MS } from '@snag/app-core/lib/foreground';
import { createSnag, getFileUrls, getSnags, getThings } from '@snag/app-core/lib/supabase';
import { useDockClearance } from '@snag/app-core/navigation/Dock';

import AddDocumentSheet from '../components/AddDocumentSheet';
import AddThingSheet from '../components/AddThingSheet';
import AddUpkeepSheet from '../components/AddUpkeepSheet';
import { VehicleForm } from '../components/VehicleSheets';
import VehicleView, { type VehicleSheet } from '../components/VehicleView';
import { DocumentRecordRow } from '../components/DocumentRow';
import PictureView from '../components/PictureView';
import RoomGrid from '../components/RoomGrid';
import { NO_OUTLINE } from '../components/noOutline';
import {
  AddPill, GUTTER, HomeChips, iconPicture, RecordRow, Section,
} from '../components/RecordParts';
import { useAddThing } from '../hooks/useAddThing';
import { useVehicles } from '../hooks/useVehicles';
import { noteFound } from '../lib/notes';
import { documentsAt } from '../lib/documentsAt';
import { isFinish } from '../lib/finishes';
import { labelsToCheck } from '../lib/labelChecks';
import {
  countItems, itemLine, itemPicture, itemsOf, ownerOf, roleOf, roomPicture, subjectsOf, SHUT_OFFS, OTHER_SHUT_OFF,
} from '../lib/record';
import { arrangeRooms, readRoomOrder, readRoomOrderHere, saveRoomOrder } from '../lib/roomOrder';
import { dueNow } from '../lib/upkeep';
import { vehicleJobTitle, vehicleLine, VEHICLES, VEHICLE_TYPES, type VehicleType } from '../lib/vehicles';
import type { HouseDocument, RootStackParamList, Snag, Thing } from '../types';

type Nav = NativeStackNavigationProp<RootStackParamList>;
/** One home's record, for a search across all of them. */
interface Found { id: string; name: string; things: Thing[]; documents: HouseDocument[] }

/**
 * The first page: search, what is due, and a picture of every room that holds something.
 *
 * Everything recorded is one tap into a room or one word into the search, and
 * nothing here counts how much is left to do. One line appears when a service
 * date is within a week or past; nothing is sent to anybody's phone.
 *
 * A boat, car or caravan chosen along the top has its one page here instead.
 */
export default function HouseScreen() {
  const clearance = useDockClearance();
  const navigation = useNavigation<Nav>();
  const insets = useEdgeInsets();
  const { profile, properties, activeProperty, setActiveProperty, locations } = useHousehold();
  const createRoom = useCreateRoom();
  const { showToast } = useToast();
  const { vehicles, vehicle: shown, show, reload: reloadVehicles } = useVehicles();
  const placeId = activeProperty?.id ?? null;

  const [query, setQuery] = useState('');
  const [typing, setTyping] = useState(false);
  const [things, setThings] = useState<Thing[]>([]);
  const [documents, setDocuments] = useState<HouseDocument[]>([]);
  const [jobs, setJobs] = useState<Snag[]>([]);
  const [labels, setLabels] = useState<string[]>([]);
  const [others, setOthers] = useState<Found[] | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [refreshing, setRefreshing] = useState(false);
  const [open, setOpen] = useState<'add' | 'document' | 'date' | 'room' | 'due' | 'record' | 'vehicle' | null>(null);
  const [sheet, setSheet] = useState<VehicleSheet>(null);
  const [type, setType] = useState<VehicleType>('car');

  // An older read landing late must not put back another home's rooms.
  const seq = useRef(0);
  const load = useCallback(async () => {
    // No place yet is the places still loading, not a record that failed to.
    if (!placeId) return;
    const mine = ++seq.current;
    try {
      const [rows, papers, checks, open] = await Promise.all([
        getThings(placeId),
        documentsAt(placeId),
        labelsToCheck(placeId),
        // Every home's, because something due at the other one is still due.
        getSnags({ kind: 'upkeep', status: ['open', 'doing'] }).catch(() => []),
      ]);
      if (mine !== seq.current) return;
      setThings(rows);
      setDocuments(papers);
      setLabels(checks);
      setJobs(open);
      setState('ready');
      // The rooms are drawn before their photos are signed, never after.
      const paths = [...new Set(rows.map((t) => t.photoPaths[0]).filter(Boolean))] as string[];
      if (paths.length === 0) return;
      const signed = await getFileUrls(paths).catch(() => ({} as Record<string, string>));
      setUrls((now) => ({ ...now, ...signed }));
    } catch (err) {
      console.error('Failed to load the record:', err);
      if (mine === seq.current) setState((now) => (now === 'ready' ? now : 'failed'));
    }
  }, [placeId]);

  useEffect(() => {
    setState('loading');
    setOthers(null);
    void load();
  }, [load]);
  useEffect(() => navigation.addListener('focus', load), [navigation, load]);
  useOnReturn(() => {
    if (navigation.isFocused?.() ?? true) void load();
  }, RETURN_RELOAD_MS);

  /** This person's own order for this home, once they have moved a room. */
  const [order, setOrder] = useState<string[] | null>(null);
  // Counts reads and moves, so an answer from before a move cannot undo it.
  const orderSeq = useRef(0);
  const readOrder = useCallback(async () => {
    if (!placeId) return;
    const mine = ++orderSeq.current;
    const keep = (keys: string[] | null) => { if (keys && orderSeq.current === mine) setOrder(keys); };
    keep(await readRoomOrderHere(profile.id, placeId));
    keep(await readRoomOrder(profile.id, placeId));
  }, [placeId, profile.id]);
  useEffect(() => {
    setOrder(null);
    void readOrder();
    return () => { orderSeq.current += 1; };
  }, [readOrder]);
  // Moved on another device since.
  useOnReturn(() => { void readOrder(); }, RETURN_RELOAD_MS);
  const [moving, setMoving] = useState(false);
  const page = useRef<ScrollView>(null);
  const scroll = useRef({ y: 0, view: 0, content: 0 });
  function scrollBy(dy: number): number {
    const from = scroll.current.y;
    const to = Math.max(0, Math.min(from + dy, scroll.current.content - scroll.current.view));
    page.current?.scrollTo({ y: to, animated: false });
    scroll.current.y = to;
    return to - from;
  }

  const adding = useAddThing(load);

  /** Rooms added here are drawn for the rest of the visit, so adding one shows. */
  const [added, setAdded] = useState<string[]>([]);
  useEffect(() => setAdded([]), [placeId]);
  async function addRoom(name: string): Promise<boolean> {
    const here = roomAlreadyHere(locations.map((l) => l.name), name);
    if (here) showToast(`${here} added`);
    else if (!(await adding.addRoom(name))) return false;
    setAdded((now) => [...now, here ?? name]);
    return true;
  }

  // Set up's *Try it*, sent here because this is where each of them starts.
  const firstCapture = useFirstCapture();
  useEffect(() => {
    if (!placeId) return;
    const action = firstCapture.takeAction(['addRoom', 'addThing', 'addUpkeep']);
    if (action === 'addRoom') setOpen('room');
    else if (action === 'addThing') adding.open(null);
    else if (action === 'addUpkeep') setOpen('date');
    // `adding` is re-made every render; the hand-off is taken exactly once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placeId, firstCapture]);

  const searching = query.trim().length > 0;
  // The other homes are read the first time somebody searches, not on every visit.
  useEffect(() => {
    if (!searching || others || properties.length < 2) return;
    setOthers([]);
    void (async () => {
      for (const home of properties.filter((one) => one.id !== placeId)) {
        const rows = await getThings(home.id).catch(() => []);
        const papers = await documentsAt(home.id);
        setOthers((now) => [...(now ?? []), { id: home.id, name: home.name, things: rows, documents: papers }]);
      }
    })();
  }, [searching, others, properties, placeId]);

  const names = [...properties, ...vehicles].map((one) => one.name ?? '');
  const due = useMemo(
    () => jobs.filter((job) => dueNow(job)).sort((a, b) => a.dueAt!.localeCompare(b.dueAt!)),
    [jobs],
  );
  // Its row as this page last read it, once the home it is kept with has landed.
  const vehicle = shown ? things.find((one) => one.id === shown.id) ?? shown : null;
  const items = useMemo(() => itemsOf(things), [things]);
  /**
   * Rooms in the order somebody put them in, or the usual one; whole house has a
   * row of its own. A room with nothing recorded is not drawn, unless it was
   * added on this visit.
   */
  const rooms = useMemo(() => {
    const names = locations.map((l) => l.name);
    const used = houseRooms(names, items, []).filter((room) => room.room !== null && room.recorded.length > 0);
    // A photo of the room or a fact about it is something recorded there too.
    const noted = names.filter((name) => !used.some((room) => room.name === name)
      && (added.includes(name) || things.some((t) => t.room === name && !ownerOf(t, things))));
    const drawn = [...used, ...noted.map((name) => ({ room: name, name, recorded: [], ghosts: [] } as HouseRoom))]
      .map((room) => ({ ...room, key: locations.find((l) => l.name === room.name)?.id ?? room.name }));
    const at = (name: string) => (names.includes(name) ? names.indexOf(name) : names.length);
    return arrangeRooms(drawn.sort((a, b) => at(a.name) - at(b.name)), order);
  }, [locations, items, things, added, order]);
  /**
   * What *Add a room* treats as already here. A room the home has but the page
   * is not drawing is offered again as a card, when the cards have it by that name.
   */
  const roomsHere = useMemo(() => {
    const cards = roomsToOffer([]);
    const drawn = rooms.map((room) => room.name);
    const hidden = locations.map((l) => l.name).filter((name) => !drawn.includes(name));
    return [...drawn, ...hidden.filter((name) => !roomAlreadyHere(cards, name))];
  }, [locations, rooms]);
  const pictures = useMemo(
    () => new Map(rooms.map((room) => [room.name, roomPicture(room.name, things)])),
    [rooms, things],
  );
  const homes: Found[] = searching && activeProperty
    ? [{ id: activeProperty.id, name: activeProperty.name, things, documents }, ...(others ?? [])]
    : [];
  const results = homes
    .map((home) => ({
      ...home,
      things: searchThings(home.things.filter((t) => roleOf(t) !== 'room'), query),
      documents: searchDocuments(home.documents, query),
    }))
    .filter((home) => home.things.length + home.documents.length > 0);

  /** A service belongs to an item, so it opens there; anything else opens on its own page. */
  function openDue(job: Snag) {
    setOpen(null);
    const about = job.linkedThings[0];
    const its = vehicles.find((one) => job.linkedThings.some((t) => t.id === one.id));
    if (its) show(its);
    else if (about) navigation.navigate('ThingDetail', { thingId: about.id });
    else navigation.navigate('UpkeepDetail', { snagId: job.id });
  }
  const dueTitle = (job: Snag) => vehicleJobTitle(job, vehicles) ?? snagHeadline(job);
  const placeOf = (job: Snag) => (properties.length > 1
    ? properties.find((home) => home.id === job.propertyId)?.name ?? null
    : null);

  return (
    <View style={styles.screen}>
      <View style={[styles.top, { paddingTop: insets.top + 12 }]}>
        <View style={[styles.search, typing && styles.searchOn]}>
          <Icon name="search" size={22} color={Colors.textPrimary} />
          <TextInput
            style={[styles.searchBox, NO_OUTLINE]}
            ring={false}
            onFocus={() => setTyping(true)}
            onBlur={() => setTyping(false)}
            value={query}
            onChangeText={setQuery}
            placeholder="Search everything"
            placeholderTextColor={Colors.textPrimary}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            accessibilityLabel="Search everything"
          />
          {searching ? (
            <Pressable
              onPress={() => setQuery('')}
              style={styles.clear}
              accessibilityRole="button"
              accessibilityLabel="Clear the search"
            >
              <Icon name="close" size={20} color={Colors.textPrimary} />
            </Pressable>
          ) : null}
          <AddPill onPress={() => setOpen('add')} accessibilityLabel="Add" />
        </View>
      </View>

      <ScrollView
        ref={page}
        scrollEnabled={!moving}
        scrollEventThrottle={16}
        onScroll={(e) => { scroll.current.y = e.nativeEvent.contentOffset.y; }}
        onLayout={(e) => { scroll.current.view = e.nativeEvent.layout.height; }}
        onContentSizeChange={(_w, h) => { scroll.current.content = h; }}
        contentContainerStyle={{ paddingBottom: Math.max(clearance, 64) + GUTTER, flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={(
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={Colors.primary}
          />
        )}
      >
        {searching ? null : <HomeChips />}

        {state === 'loading' ? (
          <ActivityIndicator color={Colors.primary} style={styles.waiting} accessibilityLabel="Loading" />
        ) : state === 'failed' ? (
          // Empty rooms here would say nothing was ever recorded.
          <EmptyState
            icon="alert-circle-outline"
            title="Couldn't load your records"
            message="Check your connection. Nothing has been lost."
            actionLabel="Try again"
            onAction={() => {
              setState('loading');
              void load();
            }}
          />
        ) : searching ? (
          <View style={styles.results}>
            {results.map((home) => (
              <Section key={home.id} title={properties.length > 1 ? home.name : 'Found'} first>
                {home.things.map((thing) => {
                  const role = roleOf(thing);
                  if (role === 'shutoff') {
                    return (
                      <RecordRow
                        key={thing.id}
                        picture={iconPicture((SHUT_OFFS[thing.name ?? ''] ?? OTHER_SHUT_OFF).icon)}
                        title={`Turn off the ${(thing.name ?? '').toLowerCase()}`}
                        detail={thing.spec.where}
                        onPress={() => navigation.navigate('ShutOff', { thingId: thing.id })}
                      />
                    );
                  }
                  const owner = ownerOf(thing, home.things);
                  if (role === 'vehicle' || (role === 'fact' && owner)) {
                    const its = role === 'vehicle' ? thing : owner!;
                    return (
                      <RecordRow
                        key={thing.id}
                        picture={itemPicture(its)}
                        url={urls[its.photoPaths[0] ?? '']}
                        title={role === 'vehicle' ? thing.name ?? '' : `${thing.name}, ${thing.notes}`}
                        detail={role === 'vehicle' ? [vehicleLine(its), its.serial].filter(Boolean).join(', ') : its.name}
                        onPress={() => {
                          setQuery('');
                          show(its);
                        }}
                      />
                    );
                  }
                  if (role === 'fact') {
                    return (
                      <RecordRow
                        key={thing.id}
                        picture={iconPicture('house')}
                        title={thing.name ?? ''}
                        detail={thing.notes}
                        onPress={() => {
                          // Whole house is the home being shown, so that has to be this one.
                          show(null);
                          setActiveProperty(home.id);
                          navigation.navigate('HouseRoom', { room: null });
                        }}
                      />
                    );
                  }
                  return (
                    <RecordRow
                      key={thing.id}
                      picture={itemPicture(thing)}
                      url={urls[thing.photoPaths[0] ?? '']}
                      title={thing.name || itemLine(thing)}
                      detail={noteFound(thing, query) ?? (itemLine(thing) || owner?.name)}
                      onPress={() => navigation.navigate('ThingDetail', { thingId: thing.id })}
                    />
                  );
                })}
                {home.documents.map((document) => (
                  <DocumentRecordRow
                    key={document.id}
                    document={document}
                    onPress={() => navigation.navigate('DocumentDetail', { documentId: document.id })}
                  />
                ))}
              </Section>
            ))}
            {results.length === 0 ? (
              <View style={styles.none}>
                <Text style={styles.noneTitle}>Nothing found for “{query.trim()}”</Text>
                <Text style={styles.noneText}>Try a room, a brand or part of a model number.</Text>
              </View>
            ) : null}
          </View>
        ) : (
          <>
            {due.length > 0 ? (
              <Quiet
                late
                words={due.length === 1
                  ? `${dueTitle(due[0])}, ${(describeDue(due[0]) ?? '').replace(/^D/, 'd')}`
                  : `${due.length} things are due`}
                onPress={() => (due.length === 1 ? openDue(due[0]) : setOpen('due'))}
              />
            ) : null}
            {labels.length > 0 ? (
              <Quiet
                words={labels.length === 1 ? '1 label to check' : `${labels.length} labels to check`}
                onPress={() => navigation.navigate('ThingDetail', { thingId: labels[0] })}
              />
            ) : null}

            {vehicle && activeProperty ? (
              <VehicleView
                key={vehicle.id}
                vehicle={vehicle}
                home={activeProperty}
                things={things}
                documents={documents}
                jobs={jobs}
                urls={urls}
                names={names}
                open={sheet}
                setOpen={setSheet}
                onChanged={async () => { await Promise.all([load(), reloadVehicles()]); }}
                onDeleted={() => {
                  show(null);
                  void reloadVehicles();
                  void load();
                }}
                onAddDocument={() => setOpen('document')}
                onAllDocuments={() => navigation.navigate('Main', { screen: 'Documents' })}
              />
            ) : <View style={styles.rooms}>
              <RoomGrid
                rooms={rooms}
                renderRoom={roomTile}
                labelOf={(room) => `${room.name}, ${countItems(room.recorded.length).toLowerCase()}`}
                // The first room is drawn across the page when it has a picture to draw.
                isWide={(room) => {
                  const picture = pictures.get(room.name);
                  return !!(picture?.path || picture?.drawing);
                }}
                wideExtra={WIDE_HEIGHT - PICTURE_HEIGHT}
                onOpen={(room) => navigation.navigate('HouseRoom', { room: room.room })}
                onReorder={(keys) => {
                  orderSeq.current += 1;
                  setOrder(keys);
                  if (placeId) void saveRoomOrder(profile.id, placeId, keys);
                }}
                onDragChange={setMoving}
                scrollBy={scrollBy}
                last={<AddRoomTile onPress={() => setOpen('room')} />}
              />
            </View>}

            <View style={styles.more}>
              {vehicle ? null : <><RecordRow
                picture={iconPicture('house')}
                title="Whole house"
                detail="Insurance, council papers and facts"
                onPress={() => navigation.navigate('HouseRoom', { room: null })}
              />
              {items.some(isFinish) ? (
                <RecordRow
                  picture={iconPicture('paint')}
                  title="Finishes"
                  detail="Paint, tiles and flooring"
                  onPress={() => navigation.navigate('Finishes')}
                />
              ) : null}
              <RecordRow
                picture={iconPicture('calendar')}
                title="Service dates"
                detail="What is due next, and how often"
                onPress={() => navigation.navigate('Upkeep')}
              /></>}
              {items.length > 0 || vehicle ? (
                <RecordRow
                  picture={iconPicture('share')}
                  title="Share records"
                  detail="For a repair, a claim or a new owner"
                  onPress={() => navigation.navigate('ShareRecords')}
                />
              ) : null}
              <RecordRow
                picture={iconPicture('add')}
                title="Add another record"
                detail="A holiday home, boat, car or caravan"
                onPress={() => setOpen('record')}
              />
              <RecordRow
                picture={iconPicture('person')}
                title="Account"
                detail="Your name, your household and signing out"
                onPress={() => navigation.navigate('Profile')}
              />
            </View>
          </>
        )}
      </ScrollView>

      <Sheet visible={open === 'add' && !!vehicle} title={`Add to ${vehicle?.name}`} onClose={() => setOpen(null)}>
        <View>
          <RecordRow
            picture={iconPicture('document')}
            title="A document"
            detail="Such as a receipt, a warrant or insurance"
            onPress={() => setOpen('document')}
          />
          {([
            ['wrench', 'Work done', 'Such as a service or repair', 'work'],
            ['thing', 'A part', 'Such as tyres, a battery or an engine', 'part'],
            ['camera', 'A photo', null, 'photo'],
          ] as const).map(([icon, title, detail, next]) => (
            <RecordRow
              key={next}
              picture={iconPicture(icon)}
              title={title}
              detail={detail}
              onPress={() => {
                setOpen(null);
                setSheet(next);
              }}
            />
          ))}
        </View>
      </Sheet>
      <Sheet visible={open === 'record'} title="What do you want to add?" onClose={() => setOpen(null)}>
        <View>
          <RecordRow
            picture={{ ...iconPicture('house'), drawing: { name: 'outside' } }}
            title="Holiday home"
            detail="With its own rooms and shut-offs"
            onPress={() => {
              setOpen(null);
              navigation.navigate('Household');
            }}
          />
          {VEHICLE_TYPES.map((one) => (
            <RecordRow
              key={one}
              picture={itemPicture({ kind: 'fabric', name: null, spec: { role: 'vehicle', type: one }, photoPaths: [] })}
              title={VEHICLES[one].label}
              detail={VEHICLES[one].detail}
              onPress={() => {
                setType(one);
                setOpen('vehicle');
              }}
            />
          ))}
        </View>
      </Sheet>
      {activeProperty ? (
        <VehicleForm
          visible={open === 'vehicle'}
          type={type}
          vehicle={null}
          home={activeProperty}
          taken={names}
          suggested={type === 'other' || vehicles.some((one) => one.name === VEHICLES[type].label) ? '' : VEHICLES[type].label}
          onClose={() => setOpen(null)}
          onSaved={async (saved) => {
            setOpen(null);
            show(saved);
            showToast(`${saved.name} added`);
            await Promise.all([load(), reloadVehicles()]);
          }}
        />
      ) : null}
      <Sheet visible={open === 'add' && !vehicle} title="Add" onClose={() => setOpen(null)}>
        <View>
          <RecordRow
            picture={iconPicture('camera')}
            title="An item"
            detail="Take a photo of its label, or enter the details"
            onPress={() => {
              setOpen(null);
              adding.open(null);
            }}
          />
          <RecordRow
            picture={iconPicture('document')}
            title="A document"
            detail="Take a photo, choose a file or write a note"
            onPress={() => setOpen('document')}
          />
          <RecordRow
            picture={iconPicture('calendar')}
            title="A service date"
            detail="Such as gutters, filters or a heat pump"
            onPress={() => setOpen('date')}
          />
        </View>
      </Sheet>
      <Sheet visible={open === 'due'} title="Due now" onClose={() => setOpen(null)} closeLabel="Close">
        <View>
          {due.map((job) => (
            <RecordRow
              key={job.id}
              title={dueTitle(job)}
              detail={[describeDue(job), placeOf(job)].filter(Boolean).join(', ')}
              onPress={() => openDue(job)}
            />
          ))}
        </View>
      </Sheet>

      <AddThingSheet {...adding.sheet} recorded={items} />
      {activeProperty ? (
        <AddDocumentSheet
          visible={open === 'document'}
          householdId={activeProperty.householdId}
          propertyId={activeProperty.id}
          things={subjectsOf(things)}
          about={vehicle}
          locations={locations}
          onClose={() => setOpen(null)}
          onAdded={(documentId) => {
            setOpen(null);
            showToast('Saved', {
              label: 'Open', onPress: () => navigation.navigate('DocumentDetail', { documentId }),
            });
            void load();
          }}
        />
      ) : null}
      <AddUpkeepSheet
        visible={open === 'date'}
        locations={locations}
        onAdd={async (job) => {
          if (!placeId) throw new Error('Add a home before adding a service date.');
          await createSnag({ propertyId: placeId, ...job });
          setOpen(null);
          showToast('Saved', { label: 'Open', onPress: () => navigation.navigate('Upkeep') });
          await load();
        }}
        onCreateRoom={createRoom}
        onClose={() => setOpen(null)}
      />
      <AddRoomSheet
        visible={open === 'room'}
        existing={roomsHere}
        onAdd={addRoom}
        onOpen={(room) => {
          setOpen(null);
          navigation.navigate('HouseRoom', { room });
        }}
        onClose={() => setOpen(null)}
      />
    </View>
  );

  function roomTile(room: HouseRoom, across: boolean) {
    const picture = pictures.get(room.name)!;
    const paints = [...new Set(room.recorded.map((t) => (t.kind === 'finish' ? swatchColour(t.spec) : null)))]
      .filter((hex): hex is string => !!hex).slice(0, 3);
    return (
      <>
        <PictureView
          picture={picture}
          url={urls[picture.path ?? '']}
          iconSize={28}
          named
          style={[styles.picture, across && styles.pictureWide]}
        />
        <View style={styles.tileHead}>
          <Text style={styles.tileName} numberOfLines={1}>{room.name}</Text>
          {paints.map((hex) => <View key={hex} style={[styles.paint, { backgroundColor: hex }]} />)}
        </View>
        <Text style={styles.tileCount}>{countItems(room.recorded.length)}</Text>
      </>
    );
  }
}

/** The last tile: a room this page is not showing yet. */
function AddRoomTile({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Add a room">
      <View style={[styles.picture, styles.addRoom]}>
        <Icon name="add" size={28} color={Colors.primary} />
      </View>
      <Text style={[styles.tileName, styles.addRoomName]} numberOfLines={1}>Add a room</Text>
    </Pressable>
  );
}

/** One line about something waiting. It is the only thing on this page that asks for anything. */
function Quiet({ words, onPress, late = false }: { words: string; onPress: () => void; late?: boolean }) {
  return (
    <Pressable onPress={onPress} style={styles.quiet} accessibilityRole="button" accessibilityLabel={words}>
      {late ? <View style={styles.dot} /> : null}
      <Text style={styles.quietText} numberOfLines={2}>{words}</Text>
      <Icon name="chevron-right" size={18} color={Colors.textPrimary} />
    </Pressable>
  );
}

const PICTURE_HEIGHT = 132;
const WIDE_HEIGHT = 212;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  top: { paddingHorizontal: 16, paddingBottom: 10, backgroundColor: Colors.background, zIndex: 2 },
  search: {
    height: 60, borderRadius: 30, borderWidth: 1, borderColor: Colors.hairline, backgroundColor: Colors.white,
    flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 18, paddingRight: 5,
    shadowColor: Colors.black, shadowOpacity: 0.12, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 3,
  },
  searchOn: { borderColor: Colors.primary, borderWidth: 2, paddingLeft: 17, paddingRight: 4 },
  searchBox: {
    flex: 1, minWidth: 0, height: 48, paddingHorizontal: 8, borderRadius: 18,
    fontSize: 16, fontWeight: Typography.semibold, color: Colors.textPrimary,
  },
  clear: { width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  waiting: { marginTop: 64 },
  quiet: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: MIN_TOUCH_TARGET, marginHorizontal: 16,
    borderBottomWidth: 1, borderBottomColor: Colors.hairline,
  },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: Colors.danger },
  quietText: { flex: 1, minWidth: 0, fontSize: 16, lineHeight: 21, color: Colors.textPrimary },
  rooms: { paddingHorizontal: 16, paddingTop: 18 },
  picture: { height: PICTURE_HEIGHT, borderRadius: 18 },
  pictureWide: { height: WIDE_HEIGHT },
  addRoom: {
    alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderStyle: 'dashed',
    borderColor: Colors.primary, backgroundColor: Colors.white,
  },
  addRoomName: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', marginTop: 9 },
  tileHead: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 9 },
  tileName: {
    flex: 1, minWidth: 0, fontSize: 17, lineHeight: 22, fontWeight: Typography.semibold, color: Colors.textPrimary,
  },
  paint: { width: 17, height: 17, borderRadius: 9, borderWidth: 1, borderColor: 'rgba(23, 25, 27, 0.2)' },
  tileCount: { fontSize: 14, lineHeight: 19, color: Colors.textMuted },
  more: { paddingHorizontal: GUTTER, paddingTop: 18 },
  results: { paddingHorizontal: GUTTER },
  none: { paddingTop: 12, gap: 6 },
  noneTitle: { fontSize: 20, lineHeight: 26, fontWeight: Typography.bold, color: Colors.textPrimary },
  noneText: { fontSize: 16, lineHeight: 22, color: Colors.textPrimary },
});
