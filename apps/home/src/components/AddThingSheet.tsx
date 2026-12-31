import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Modal,
  ScrollView,
  Pressable,
  ActivityIndicator,
  Image,
  StyleSheet,
} from 'react-native';
import { Text, TextInput } from '@snag/app-core/components/Text';
import * as DocumentPicker from 'expo-document-picker';
import { useEdgeInsets } from '@snag/app-core/hooks/useEdgeInsets';

import Icon from '@snag/app-core/components/Icon';
import { Colors, FIELD_LINE, Radius, Spacing, Typography, MIN_TOUCH_TARGET } from '@snag/app-core/constants/theme';
import DateField from '@snag/app-core/components/DateField';
import { useKeyboardInset } from '@snag/app-core/hooks/useKeyboardInset';
import { compressAndUpload, photoFileName, pickPhotos, takePhoto } from '@snag/app-core/lib/photoUpload';
import { failureReason } from '@snag/app-core/lib/deadline';
import {
  finishesOf, finishPicture, finishRooms, finishTitle, finishTypeOf, FINISH_AREAS, FINISH_TYPES, isFinish, kindOfFinish,
  specOfFinish, type Finish, type FinishType,
} from '../lib/finishes';
import { labelReadingEnabled } from '../lib/labelReading';
import { readLabel, resolveLabelReading, uploadFile } from '@snag/app-core/lib/supabase';
import {
  applyLabelReading, catalogueSuggestions, describeCycle, documentFileName, documentName,
  LabelReadError, areaWord, matchSuggestions, sameNamedThing, suggestionsForRoom, suggestRoom, swatchColour,
  dayKey, formatDayFirst, parseLooseDate, wholePlace,
  type LabelGuess, type LabelReading, type ThingInput,
} from '@snag/supabase-queries';
import {
  Location, PlaceKind, SERVICE_CYCLES, Thing, ThingKind, ThingSpec, THING_KINDS, THING_KIND_LABELS,
} from '../types';
import { itemPicture, roomPicture } from '../lib/record';
import { Chip } from './DocumentFields';
import FieldBox from './FieldBox';
import { iconPicture, LinkButton, OutlineButton, RecordRow, SolidButton } from './RecordParts';

/**
 * Adding something to the house record: the photo first, then four questions.
 *
 * **This is not capture, and it is deliberately slower than capture is.** A
 * snag is filed in ten seconds standing in front of the problem; a thing is
 * added at a workbench, or while a repairer reads a model number out. The two
 * moments do not want the same control, and the compose bar — one tap, no
 * questions — was answering the wrong one here: it produced a photograph of a
 * plate with no room, no kind and no name, which is the weakest thing the
 * record can hold.
 *
 * **The photo comes first so nobody waits on it.** Reading a label takes five
 * to forty seconds, and a walk round the house recording the heat pump, the
 * dishwasher and the dryer was a minute of watching a spinner per appliance.
 * So the shutter is step one: the photo uploads and the label is read while
 * the person answers the questions only they can — which room, what it is —
 * and by the last step the boxes are usually already filled. *Add it* never
 * waits on the read. A reading that lands afterwards is kept by the server
 * (`home.label_readings`) and turns up as a card on the thing's own page, to
 * be checked there — never written onto the record unseen.
 *
 * Three rules keep it from becoming the thirty-field form this whole tab exists
 * to avoid:
 *
 * - **Only the room and the name are required**, and both are filled in before
 *   the sheet opens whenever the + was pressed from inside a room, or a ghost
 *   was tapped — those steps are then skipped on the way forward.
 * - **Every other step can be skipped**, and skipping is a labelled control
 *   rather than a back-out.
 * - **The camera is one tap**, and it is the doorway again: a rating plate is
 *   the fastest way to capture make, model and serial without typing.
 *
 * **Both list steps are the same control**, and that is deliberate: type,
 * watch the list narrow, and if nothing is it, add what you typed. A house
 * whose rooms or appliances are not the catalogue's is a normal house, and
 * neither step is allowed to insist otherwise.
 *
 * Nothing is written to the record until the last step. `create_thing` needs
 * a kind, and a row half-created by somebody who walked away mid-flow is
 * exactly the unconfirmed entry the ghost design exists to keep out.
 */

type Step = 'photo' | 'room' | 'what' | 'details';

/** One empty list for every render, so what is drawn from it is not rebuilt each time. */
const NO_THINGS: Thing[] = [];

const FINISHES = FINISH_TYPES.map((name) => ({ name, kind: kindOfFinish(name) }));

/** One round from today, as it is typed. */
function oneRoundOut(days: number): string {
  const due = new Date();
  due.setDate(due.getDate() + days);
  return formatDayFirst(dayKey(due));
}

/** The kinds offered here. A tap, a handle or a light is a fitting, which the other apps do not offer. */
const KINDS: ThingKind[] = [...THING_KINDS, 'fitting'];

const STEPS: Step[] = ['photo', 'room', 'what', 'details'];

/** Where reading the photographed label has got to. Never blocks a step. */
type Reading =
  | { state: 'idle' }
  | { state: 'reading' }
  /** Landed, but the boxes are on a later step: laid in when it is reached. */
  | { state: 'landed' }
  | { state: 'read'; filled: string[] }
  | { state: 'failed'; words: string };

/** Where the photo's upload has got to. Only *Add it* ever waits on this. */
type Upload = 'idle' | 'uploading' | 'done' | 'failed';

interface Props {
  visible: boolean;
  locations: Location[];
  /** What the place is: its areas and what it probably has differ. */
  placeKind?: PlaceKind;
  /** `<household_id>` — the storage folder the RLS policies read. */
  pathPrefix: string | null;
  /** Set when the + was pressed inside a room, or a ghost was tapped. */
  start?: { room?: string | null; name?: string | null; kind?: ThingKind; finish?: FinishType } | null;
  /**
   * Creates a room tag and returns whether it worked. The moment somebody
   * notices the conservatory is missing is the moment they are trying to record
   * something in it, so the list of rooms has to be editable from inside the
   * flow rather than three screens away in Profile.
   */
  onAddRoom: (name: string) => Promise<boolean>;
  onCancel: () => void;
  /** Resolves false when the write was refused, so the sheet knows it is still open for a reason. */
  onAdd: (input: Omit<ThingInput, 'propertyId'>, firstService?: string | null) => Promise<boolean | void>;
  /**
   * A reading that landed after *Add it*: it is waiting on the thing's page,
   * and the screen may want to say so. `readable` is false when there was no
   * label to be made out.
   */
  onLateReading?: (name: string, readable: boolean) => void;
  /** Everything recorded at this place, to say so when the room already has one by this name. */
  recorded?: Thing[];
  /** *Open that one*: leaves the walkthrough, writing nothing, for the thing already recorded. */
  onOpenThing?: (thingId: string) => void;
  /** One of the finishes already recorded, chosen instead of typing it again. */
  onUseFinish?: (finish: Finish, room: string | null) => void;
  /** What the last button says it goes to, when that is not a room: a car's or a boat's name. */
  placeName?: string | null;
}

export default function AddThingSheet({
  visible, locations, placeKind = 'home', pathPrefix, start, onAddRoom, onCancel, onAdd, onLateReading,
  recorded = NO_THINGS, onOpenThing, onUseFinish, placeName = null,
}: Props) {
  const insets = useEdgeInsets();
  const keyboard = useKeyboardInset();

  const [step, setStep] = useState<Step>('photo');
  /** Steps already answered when the sheet opened, passed over on the way forward. */
  const [skipped, setSkipped] = useState<Step[]>([]);
  const [room, setRoom] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<ThingKind>('appliance');
  const [naming, setNaming] = useState(false);
  /** Which sort of finish, once somebody has said: flooring and a benchtop are both kind `tile`. */
  const [finishType, setFinishType] = useState<FinishType | null>(null);
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  /** Only ever filled from the label: the walkthrough does not ask for it. */
  const [serial, setSerial] = useState('');
  /** A paint's sheen, tint, product and swatch, when the tin said them. */
  const [spec, setSpec] = useState<ThingSpec>({});
  const [reading, setReading] = useState<Reading>({ state: 'idle' });
  /** What the reader thinks the thing is. Offered on *What is it?*, never chosen past a choice. */
  const [guess, setGuess] = useState<LabelGuess | null>(null);
  // Bumped on every open, so a reading that lands after the sheet has been
  // closed and reopened fills nothing in a walkthrough it was never for.
  const openCount = useRef(0);
  // Bumped on every photo, so a retake's reading wins over the first one's.
  const photoCount = useRef(0);
  /** A reading that landed before its boxes were on screen. */
  const landed = useRef<LabelReading | null>(null);
  const readingId = useRef<string | null>(null);
  /** Opens whose *Add it* went through, and what the thing was called — for a reading landing later. */
  const submitted = useRef(new Map<number, string>());
  /** Whether the kind has been said by somebody — the start, or a tap on *What is it?*. */
  const kindSaid = useRef(false);
  /** The guess is pre-selected at most once, so choosing something else is never undone. */
  const guessOffered = useRef(false);
  /**
   * Whether anybody has answered *Which room?* — a tap, or the + pressed inside
   * a room. Once they have, the photo's room is never laid over it.
   */
  const roomChosen = useRef(false);
  /** The room the photo chose, while it is still the one selected. */
  const [roomFromPhoto, setRoomFromPhoto] = useState<string | null>(null);
  const [localUri, setLocalUri] = useState<string | null>(null);
  const [upload, setUpload] = useState<Upload>('idle');
  const uploading = useRef<Promise<string | null> | null>(null);
  const [photoPath, setPhotoPath] = useState<string | null>(null);
  const [takes, setTakes] = useState('');
  // There were suggested parts and a suggested cycle here, "for this model",
  // from the model's memory — four scans of one heat pump gave three different
  // filter sets. What the maker says is looked up on its own website now, and
  // checked, and it waits on the thing's page (`ProductFactsCard`).
  const [serviceDays, setServiceDays] = useState<number | null>(null);
  /** The day it is next due, as typed. */
  const [firstService, setFirstService] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  /** For a paint: which surface in the room. "Main wall", "Windows". */
  const [where, setWhere] = useState('');
  /** Free text on the last step. A paint answers with a surface instead. */
  const [note, setNote] = useState('');
  const [docPath, setDocPath] = useState<string | null>(null);
  const [docLabel, setDocLabel] = useState<string | null>(null);
  /** What they typed into the room step's search. Never a value, only a filter. */
  const [lookRoom, setLookRoom] = useState('');
  /** What they typed into *What is it?*'s search. Never a value, only a filter. */
  const [look, setLook] = useState('');
  const [busy, setBusy] = useState(false);
  /** *Add it* waiting on the upload, which is the one wait left. */
  const [saving, setSaving] = useState(false);

  // Reset on every open. A sheet that remembers the last thing somebody added
  // offers the bathroom's extractor fan while they are standing in the garage.
  useEffect(() => {
    if (!visible) return;
    setRoom(start?.room ?? null);
    roomChosen.current = !!start && start.room !== undefined;
    setRoomFromPhoto(null);
    setName(start?.name ?? '');
    setKind(start?.finish ? kindOfFinish(start.finish) : start?.kind ?? 'appliance');
    kindSaid.current = !!start?.kind || !!start?.finish;
    guessOffered.current = false;
    // Told it is a fitting, *What is it?* asks for its name and nothing else.
    setNaming(start?.kind === 'fitting' && !start.name);
    setFinishType(start?.finish ?? null);
    setMake('');
    setModel('');
    setSerial('');
    setSpec({});
    setReading({ state: 'idle' });
    setGuess(null);
    landed.current = null;
    readingId.current = null;
    openCount.current += 1;
    photoCount.current += 1;
    setLocalUri(null);
    setUpload('idle');
    uploading.current = null;
    setPhotoPath(null);
    setTakes('');
    setServiceDays(null);
    setFirstService('');
    setProblem(null);
    setWhere('');
    setNote('');
    setDocPath(null);
    setDocLabel(null);
    setLookRoom('');
    setLook('');
    setBusy(false);
    setSaving(false);
    // Tapping a ghost has already answered which room and what it is; the + on
    // a heading has answered the room. `room: null` from the Whole house
    // heading is a choice; `room` absent is nobody having chosen yet.
    // Collapsing the two would send somebody who pressed + on a heading back
    // to a question they just answered. Skipped steps are only passed over on
    // the way forward: Back still reaches them, so a room can be changed.
    const answered: Step[] = [];
    if (start && start.room !== undefined) answered.push('room');
    if (start?.name || start?.finish) answered.push('what');
    setSkipped(answered);
    setStep('photo');
  }, [visible, start]);

  // What the boxes hold this render, for a reading that lands later.
  const latest = useRef({ name, make, model, serial, takes, spec });
  latest.current = { name, make, model, serial, takes, spec };
  const kindNow = useRef(kind);
  kindNow.current = kind;

  const flow = STEPS.filter((one) => one === step || !skipped.includes(one));
  const index = flow.indexOf(step);
  const painting = kind === 'finish';
  /** Paint, a tile, flooring: it went on a surface, and has no part, service or serial. */
  const surfacing = isFinish({ kind });
  const type = finishTypeOf({ kind, spec: finishType ? specOfFinish(finishType) : {} });
  const fitting = kind === 'fitting';
  /**
   * Something this room already has under this name, said above *Add it*.
   *
   * A warning and never a lock — two smoke alarms in one hallway are real —
   * the duplicate-bill rule. It exists because a weed killer recorded in the
   * Garage looked lost and was recorded again: the second one would have been
   * this line, and *Open that one*.
   */
  const already = useMemo(
    () => (step === 'details' ? sameNamedThing(recorded, room, name) : null),
    [step, recorded, room, name],
  );

  /**
   * What this room offers — the same list the ghosts are drawn from, so the two
   * cannot disagree about what a room has.
   *
   * A room has one rangehood; it has as many paints as it has surfaces. The
   * ghost prompts for the first paint and this offers every one after it, which
   * is why Paint stays here whatever is already recorded and the other
   * suggestions do not.
   */
  const suggestions = useMemo(() => (room ? suggestionsForRoom(room, placeKind) : []), [room, placeKind]);

  /** The same sort of finish this home already has, so its code is never typed twice. */
  const sameSort = useMemo(
    () => (surfacing && onUseFinish ? finishesOf(recorded).filter((one) => one.type === type) : []),
    [surfacing, onUseFinish, recorded, type],
  );

  /**
   * What *What is it?* offers: this room's own list first, then the rest of the
   * house's vocabulary — because not every house is laid out the same, and a
   * picker that only ever offers the catalogue's idea of a kitchen quietly
   * insists everybody's rooms are arranged like it.
   */
  const elsewhere = useMemo(() => {
    const mine = new Set(suggestions.map((one) => one.name));
    const all = catalogueSuggestions(placeKind);
    // Every sort of finish, in a home: the catalogue only ever suggests paint.
    const finishes = placeKind === 'home' ? FINISHES.filter((one) => !all.some((had) => had.name === one.name)) : [];
    return [...all, ...finishes].filter((one) => !mine.has(one.name))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [suggestions, placeKind]);

  /**
   * The rooms this property has, narrowed by whatever is in the box.
   *
   * Substring anywhere and case-insensitive, exactly like *What is it?*'s
   * matcher — somebody hunting the living room types "living", and somebody
   * hunting it from the other end types "room". Neither should come back empty.
   */
  const roomQuery = lookRoom.trim().toLowerCase();
  const roomMatches = locations.filter((one) => one.name.toLowerCase().includes(roomQuery));
  const wholeHouseMatches = wholePlace(placeKind).toLowerCase().includes(roomQuery);
  const noRoomMatch = roomQuery.length > 0 && roomMatches.length === 0 && !wholeHouseMatches;

  const hereMatches = matchSuggestions(suggestions, look);
  const elsewhereMatches = matchSuggestions(elsewhere, look);
  const searchingList = look.trim().length > 0;
  const noMatch = searchingList && hereMatches.length === 0 && elsewhereMatches.length === 0;

  /** Whatever was typed, as the name of something new. */
  function nameItYourself(from: string) {
    setName(from);
    setKind(from ? 'appliance' : kind);
    setFinishType(null);
    kindSaid.current = true;
    setNaming(true);
  }

  /** A suggestion tapped on *What is it?* — the catalogue's, or the photo's. */
  function choose(suggestion: { name: string; kind: ThingKind }) {
    setKind(suggestion.kind);
    kindSaid.current = true;
    const sort = FINISH_TYPES.find((one) => one === suggestion.name && kindOfFinish(one) === suggestion.kind) ?? null;
    setFinishType(sort);
    if (suggestion.kind === 'finish' || suggestion.kind === 'tile') {
      // A paint is not called "Paint" — it is called Half Spanish White, and
      // that is the answer somebody came to this tab for. The tin may already
      // have said it.
      setName(landed.current?.colourName ?? '');
      setNaming(true);
    } else {
      setName(suggestion.name);
    }
  }

  function next() {
    const at = STEPS.indexOf(step);
    const ahead = STEPS.slice(at + 1).find((one) => !skipped.includes(one));
    if (ahead) setStep(ahead);
  }

  function back() {
    const at = STEPS.indexOf(step);
    if (at <= 0) onCancel();
    else setStep(STEPS[at - 1]);
  }

  /**
   * A room the catalogue has never heard of, named from the search box itself.
   *
   * It writes to `home.locations`, so a conservatory added here is a room on the
   * List tab and in capture too — rooms are a property's vocabulary, not this
   * sheet's. The box is cleared on success so the list comes back showing the
   * new room selected rather than a filter that now matches one thing.
   */
  function pickRoom(next: string | null) {
    roomChosen.current = true;
    setRoomFromPhoto(null);
    setRoom(next);
  }

  /** The date follows how often until somebody types their own. */
  function pickService(days: number | null) {
    setProblem(null);
    const untouched = !firstService.trim() || (serviceDays !== null && firstService === oneRoundOut(serviceDays));
    if (days === null) setFirstService('');
    else if (untouched) setFirstService(oneRoundOut(days));
    setServiceDays(days);
  }

  async function addRoom() {
    const name = lookRoom.trim();
    if (!name || busy) return;
    setBusy(true);
    try {
      if (await onAddRoom(name)) {
        pickRoom(name);
        setLookRoom('');
      }
    } finally {
      setBusy(false);
    }
  }

  /**
   * The photo, from the camera or the library — and then straight on.
   *
   * The sheet moves to the next question the moment there is a picture, and
   * the upload and the read carry on behind it. That is the whole of what
   * stops a walk round the house being a minute of spinner per appliance.
   */
  async function shoot(source: 'camera' | 'library') {
    if (!pathPrefix) return;
    let uri: string | null = null;
    if (source === 'camera') {
      uri = await takePhoto();
    } else {
      const { uris } = await pickPhotos(1);
      uri = uris[0] ?? null;
    }
    if (!uri) return;
    setLocalUri(uri);
    startUpload(uri);
    if (step === 'photo') next();
  }

  /** Uploads the photo and, once it is in, asks what the label says. Never awaited here. */
  function startUpload(uri: string) {
    if (!pathPrefix) return;
    const mine = openCount.current;
    photoCount.current += 1;
    const shot = photoCount.current;
    // A retake starts again from nothing: the last photo's reading is not this one's.
    setPhotoPath(null);
    setReading({ state: 'idle' });
    setGuess(null);
    landed.current = null;
    readingId.current = null;
    setUpload('uploading');
    const work = (async (): Promise<string | null> => {
      try {
        const { path, error } = await compressAndUpload(uri, photoFileName(pathPrefix));
        if (error || !path) throw error ?? new Error('The photo did not upload');
        if (mine !== openCount.current || shot !== photoCount.current) return null;
        setPhotoPath(path);
        setUpload('done');
        // Off for v1 (lib/labelReading.ts): the photo is the record, and the
        // make and model are typed on the last step.
        if (labelReadingEnabled()) read(path, shot);
        return path;
      } catch (err: unknown) {
        console.error('Plate photo failed:', failureReason(err));
        if (mine === openCount.current && shot === photoCount.current) setUpload('failed');
        return null;
      }
    })();
    uploading.current = work;
  }

  /**
   * What the photographed label says.
   *
   * Not awaited by anything: the person carries on answering while this runs.
   * When it lands it fills **only what is still blank** (`applyLabelReading`)
   * — whatever somebody reached first is theirs — and says which boxes it
   * filled. If the boxes are not on screen yet it waits until they are, so the
   * kind it is laid in by is the one the person chose rather than a guess.
   *
   * A reading that lands after *Add it* is not lost: the server kept it, the
   * thing's page offers it, and `onLateReading` lets the screen say so.
   *
   * A failure is a line under the boxes, never an alert: typing it is exactly
   * what they would have done without this.
   */
  async function read(path: string, shot: number) {
    const mine = openCount.current;
    setReading({ state: 'reading' });
    const stale = () => mine !== openCount.current || shot !== photoCount.current;
    try {
      const answer = await readLabel(
        path,
        kindSaid.current ? kindNow.current : null,
        locations.map((one) => one.name),
      );
      const late = submitted.current.get(mine);
      if (late !== undefined && shot === photoCount.current) {
        submitted.current.delete(mine);
        onLateReading?.(late, !!answer.reading);
        return;
      }
      if (stale()) return;
      readingId.current = answer.readingId;
      setGuess(answer.guess);
      if (!answer.reading) {
        setReading({ state: 'failed', words: "Couldn't make out a label in that photo. Type what it says." });
        return;
      }
      landed.current = answer.reading;
      setReading({ state: 'landed' });
    } catch (err: unknown) {
      const late = submitted.current.get(mine);
      if (late !== undefined) {
        submitted.current.delete(mine);
        return;
      }
      if (stale()) return;
      readingId.current = err instanceof LabelReadError ? err.readingId : null;
      setReading({
        state: 'failed',
        words: err instanceof Error && err.message ? err.message : "Couldn't read the label",
      });
    }
  }

  // A reading lays itself into the boxes when the boxes are on screen — and
  // against what they hold *now*, so anything typed while it was out is kept.
  useEffect(() => {
    if (step !== 'details' || reading.state !== 'landed' || !landed.current) return;
    const { next: filledIn, filled } = applyLabelReading(latest.current, landed.current, kind);
    setName(filledIn.name);
    setMake(filledIn.make);
    setModel(filledIn.model);
    setSerial(filledIn.serial);
    setTakes(filledIn.takes);
    setSpec(filledIn.spec);
    setReading({ state: 'read', filled });
  }, [step, reading.state, kind]);

  // The photo's room, chosen for them only while nobody has answered *Which
  // room?* — never over a tap, and only a room this place has. It usually lands
  // while they are on that step, which is the point: the answer is lit, and
  // tapping another is all it takes to disagree.
  useEffect(() => {
    if (roomChosen.current || !guess) return;
    const names = locations.map((one) => one.name);
    const suggested = suggestRoom(guess, names);
    if (!suggested) return;
    setRoom(suggested);
    setRoomFromPhoto(suggested);
  }, [guess]);

  // The photo's guess at what the thing is, chosen for them only when nothing
  // has been chosen yet and only once — never over a tap, and never a paint,
  // whose name is a colour and whose box would pop a keyboard mid-step.
  useEffect(() => {
    if (step !== 'what' || !guess?.name || guessOffered.current) return;
    guessOffered.current = true;
    const guessKind = guess.kind ?? 'appliance';
    if (name.trim() || naming || guessKind === 'finish' || guessKind === 'tile' || guessKind === 'consumable') return;
    setKind(guessKind);
    setName(guess.name);
  }, [step, guess]);

  /**
   * The invoice, the certificate of safety, the manual.
   *
   * Uploaded here and carried into `create_thing` rather than written
   * afterwards: the bytes are in the bucket the moment this returns, and a
   * create-then-update is two chances for somebody to walk away between the
   * file landing and the row that points at it. `create_thing` takes
   * `p_document_paths` for exactly this.
   *
   * If they walk away before the last step the file is orphaned — the same
   * trade the plate photo already makes, and the same one `create_thing`'s
   * all-or-nothing write forces. The audit query in SNAG_INFRA_NOTES.md is how
   * those are found.
   */
  async function attachDocument() {
    if (busy || !pathPrefix) return;
    const picked = await DocumentPicker.getDocumentAsync({
      type: 'application/pdf',
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (picked.canceled || !picked.assets?.[0]) return;
    const asset = picked.assets[0];

    setBusy(true);
    try {
      const key = documentFileName(pathPrefix, asset.name ?? 'document.pdf');
      const { path, error } = await uploadFile(asset.uri, key, 'application/pdf');
      if (error || !path) throw error ?? new Error('The document did not upload');
      setDocPath(path);
      setDocLabel(documentName(path));
    } catch (err: unknown) {
      console.error('Document failed:', failureReason(err));
    } finally {
      setBusy(false);
    }
  }

  /** Drops a photo that would not upload, so *Add it* can go without it. */
  function withoutPhoto() {
    photoCount.current += 1;
    uploading.current = null;
    setLocalUri(null);
    setPhotoPath(null);
    setUpload('idle');
    setReading({ state: 'idle' });
  }

  /**
   * The one write. It waits on the photo's upload — `create_thing` needs the
   * stored key — and never on the read: a reading still out is kept by the
   * server and offered on the thing's page instead.
   */
  async function submit() {
    if (busy || saving) return;
    const serviced = !surfacing && !fitting && serviceDays !== null;
    // Left empty it is one round from today.
    const first = serviced && firstService.trim() ? parseLooseDate(firstService.trim()) : null;
    if (first === undefined) {
      setProblem('That date can’t be read. Try 8/11/2027.');
      return;
    }
    const mine = openCount.current;
    let path = photoPath;
    if (upload === 'uploading' && uploading.current) {
      setSaving(true);
      path = await uploading.current;
      setSaving(false);
      if (mine !== openCount.current) return;
    }
    // A photo that did not upload is said beside the button, with a way on
    // without it — never a silent save that drops it.
    if (localUri && !path) {
      setUpload('failed');
      return;
    }

    setBusy(true);
    try {
      const done = await onAdd({
        kind,
        room,
        // A paint nobody named is still a paint.
        name: name.trim() || (surfacing ? type : null),
        photoPaths: path ? [path] : [],
        documentPaths: docPath ? [docPath] : [],
        make: make.trim() || null,
        model: model.trim() || null,
        // Both only ever arrive from the label. A paint has no serial, and
        // offering the row would invent one — the thing page's own rule.
        serial: !surfacing && serial.trim() ? serial.trim() : null,
        // A paint's sheen, tint and swatch; for anything else only the year
        // it was made, which the plate gives and nothing else here asks.
        spec: painting
          ? cleanSpec(spec)
          : surfacing
            ? cleanSpec(specOfFinish(type))
            : cleanSpec({ manufactured: spec.manufactured ?? '' }),
        // A paint answers the last step with a surface; everything else answers
        // it with a part and a cycle. Neither carries the other's fields.
        consumables: surfacing ? [] : takesList,
        serviceDays: surfacing || fitting ? null : serviceDays,
        // `notes` is one column doing two jobs, and the kind decides which. For
        // a paint it is the surface — the only thing telling two colours in one
        // room apart — so it is asked in those words. For everything else it is
        // free text.
        notes: surfacing ? where.trim() || null : note.trim() || null,
      }, ...(first ? [first] : []));
      if (done === false) return;
      if (reading.state === 'read' || reading.state === 'failed') {
        // Seen in the boxes, so there is nothing left for a card to ask. A
        // busy read still being retried is left alone: its card is the answer.
        const id = readingId.current;
        const retrying = reading.state === 'failed' && /keep trying/i.test(reading.words);
        if (id && !retrying) resolveLabelReading(id, 'used').catch(() => {});
      } else if (reading.state === 'reading' || upload === 'uploading') {
        submitted.current.set(mine, name.trim() || 'it');
      }
    } finally {
      setBusy(false);
    }
  }

  // `null` is Whole house, and it is an answer only when a heading chose it.
  const canLeaveRoom = !!room || (room === null && start?.room === null);
  // A flooring known only by its code is still a flooring, once somebody has said so.
  const canLeaveWhat = !!name.trim() || (surfacing && !!finishType);
  const swatch = painting ? swatchColour(spec) : null;
  const specLine = painting
    ? [spec.product, spec.sheen, spec.tint ? `tint ${spec.tint}` : null].filter(Boolean).join(', ')
    : '';
  // The photo step with no photo yet: the camera is the step's filled button,
  // and passing it over is a quiet word under it.
  const skipping = step === 'photo' && !localUri;
  const takesList = takes.trim() ? [takes.trim()] : [];
  const guessKind = guess?.kind ?? 'appliance';
  // A box of tablets or filters is a part of something, not an item of its own.
  const offered = guess?.name && guess.kind !== 'consumable' ? guess.name : null;
  const drawn = (one: { name: string; kind: ThingKind }) => itemPicture({ ...one, spec: {}, photoPaths: [] });

  const noLeaving = (step === 'room' && !canLeaveRoom) || (step === 'what' && !canLeaveWhat);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel}>
      <Pressable style={styles.backdrop} onPress={onCancel} accessibilityLabel="Close" />
      <View
        style={[
          styles.sheet,
          { marginBottom: keyboard, paddingBottom: (keyboard > 0 ? 0 : insets.bottom) + Spacing.lg },
        ]}
      >
        <View style={styles.grab} />

        <View style={styles.head}>
          <Pressable onPress={back} style={styles.headTap} accessibilityRole="button" accessibilityLabel="Back">
            <Icon name="chevron-back" size={24} color={Colors.textPrimary} />
          </Pressable>
          <Text style={styles.step}>Step {index + 1} of {flow.length}</Text>
          <Pressable
            onPress={onCancel}
            style={[styles.headTap, styles.headEnd]}
            accessibilityRole="button"
            accessibilityLabel="Cancel"
          >
            <Text style={styles.cancel}>Cancel</Text>
          </Pressable>
        </View>

        {/* ── 1. the photo ────────────────────────────────────────────── */}
        {step === 'photo' ? (
          <>
            <Text style={styles.question} accessibilityRole="header">
              {painting ? 'Photograph the tin lid' : surfacing || fitting ? 'Take a photo' : 'Photograph the label'}
            </Text>
            <ScrollView style={styles.scroll} contentContainerStyle={styles.fields} keyboardShouldPersistTaps="handled">
              <Text style={styles.words}>
                {surfacing && !painting
                  ? 'The box, the invoice or a sample shows its name and code.'
                  : fitting ? 'Its label or box shows the brand and part number.'
                    : painting ? 'It shows the colour code and the tint.'
                      : 'It shows the make, model and serial number.'}
                {labelReadingEnabled() ? ' It is read while you carry on.' : ''}
              </Text>
              {localUri ? (
                <View style={styles.previewRow}>
                  <Image source={{ uri: localUri }} style={styles.preview} accessibilityLabel="The photo" />
                  <View style={styles.grow}>
                    <PhotoStatus upload={upload} reading={reading} />
                  </View>
                </View>
              ) : null}
              {localUri ? (
                <OutlineButton
                  label="Take another" accessibilityLabel="Take another photo" icon="camera" full
                  disabled={!pathPrefix} onPress={() => shoot('camera')}
                />
              ) : (
                <SolidButton
                  label="Take a photo" accessibilityLabel="Photograph the label" icon="camera" full
                  disabled={!pathPrefix} onPress={() => shoot('camera')}
                />
              )}
              <OutlineButton
                label={localUri ? 'Choose another' : 'Choose a photo'} accessibilityLabel="Choose a photo"
                icon="photos" full disabled={!pathPrefix} onPress={() => shoot('library')}
              />
              {/* For a thing with no plate to photograph, or somebody holding
                  the details on paper: straight on, the photo passed over. */}
              {localUri ? null : (
                <LinkButton
                  label="Enter the details myself"
                  onPress={next}
                />
              )}
            </ScrollView>
          </>
        ) : null}

        {/* ── 2. which room ───────────────────────────────────────────── */}
        {step === 'room' ? (
          <>
            <Text style={styles.question} accessibilityRole="header">Which {areaWord(placeKind)} is it in?</Text>
            {roomFromPhoto && room === roomFromPhoto ? (
              <Text style={styles.hint}>
                {roomFromPhoto}, from the photo. Tap another {areaWord(placeKind)} to change it.
              </Text>
            ) : null}
            <View style={styles.searchRow}>
              <Icon name="search" size={20} color={Colors.textPrimary} />
              <TextInput
                style={styles.searchField}
                value={lookRoom}
                onChangeText={setLookRoom}
                placeholder={placeKind === 'home' ? 'Search rooms' : 'Search areas'}
                placeholderTextColor={Colors.textMuted}
                autoCorrect={false}
                returnKeyType="done"
                onSubmitEditing={noRoomMatch ? addRoom : undefined}
                accessibilityLabel="Search the rooms"
              />
            </View>
            <ScrollView style={styles.scroll} keyboardShouldPersistTaps="handled">
              {noRoomMatch ? (
                // Not a dead end: a conservatory is not an odd house, and the
                // sheet has to be able to learn one without sending anybody away.
                <View style={styles.fields}>
                  <Text style={styles.words}>No {areaWord(placeKind)} by that name yet.</Text>
                  <SolidButton
                    label={`Add “${lookRoom.trim()}”`}
                    accessibilityLabel={`Add ${lookRoom.trim()} as a room`}
                    full
                    disabled={busy}
                    onPress={addRoom}
                  />
                </View>
              ) : (
                <>
                  {roomMatches.map((location) => (
                    <RecordRow
                      key={location.id}
                      picture={roomPicture(location.name, recorded)}
                      title={location.name}
                      selected={room === location.name}
                      onPress={() => pickRoom(location.name)}
                    />
                  ))}
                  {wholeHouseMatches ? (
                    <RecordRow
                      picture={iconPicture('house')}
                      title={wholePlace(placeKind)}
                      selected={room === null && !!start}
                      onPress={() => pickRoom(null)}
                    />
                  ) : null}
                </>
              )}
            </ScrollView>
          </>
        ) : null}

        {/* ── 3. what is it ───────────────────────────────────────────── */}
        {step === 'what' ? (
          <>
            <Text style={styles.question} accessibilityRole="header">What is it?</Text>
            {/* The photo's own answer, while there is a photo being read. The
                line is there from the start of the read, so the offer arriving
                takes the place of "looking" rather than pushing the list down
                under somebody's finger. */}
            {!naming && (upload === 'uploading' || reading.state === 'reading' || offered) ? (
              <View style={styles.guessRow}>
                {offered ? (
                  <Chip
                    label={`From the photo: ${offered}`}
                    on={guessKind === 'finish' || guessKind === 'tile'
                      ? naming && kind === guessKind
                      : name === offered}
                    onPress={() => choose({ name: offered, kind: guessKind })}
                  />
                ) : (
                  <View style={styles.readingRow}>
                    <ActivityIndicator size="small" color={Colors.primary} />
                    <Text style={styles.hint}>Looking at the photo</Text>
                  </View>
                )}
              </View>
            ) : null}
            {!naming ? (
              <View style={styles.searchRow}>
                <Icon name="search" size={20} color={Colors.textPrimary} />
                <TextInput
                  style={styles.searchField}
                  value={look}
                  onChangeText={setLook}
                  placeholder="Search"
                  placeholderTextColor={Colors.textMuted}
                  autoCorrect={false}
                  autoCapitalize="none"
                  returnKeyType="search"
                  accessibilityLabel="Search what to add"
                />
              </View>
            ) : null}
            <ScrollView style={styles.scroll} keyboardShouldPersistTaps="handled">
              {!naming && noMatch ? (
                <View style={styles.fields}>
                  <Text style={styles.words}>Nothing in the list is that. You can still add it.</Text>
                  <SolidButton
                    label={`Add “${look.trim()}”`}
                    accessibilityLabel={`Add ${look.trim()}`}
                    full
                    onPress={() => nameItYourself(look.trim())}
                  />
                </View>
              ) : null}
              {!naming && !noMatch ? hereMatches.map((suggestion) => (
                <RecordRow
                  key={suggestion.name}
                  picture={drawn(suggestion)}
                  title={suggestion.name}
                  selected={name === suggestion.name}
                  onPress={() => choose(suggestion)}
                />
              )) : null}
              {!naming && !noMatch ? (
                <LinkButton
                  label={searchingList ? `Add “${look.trim()}”` : 'Something else'}
                  onPress={() => nameItYourself(searchingList ? look.trim() : '')}
                />
              ) : null}
              {/* The rest of the house's vocabulary, below this room's own. A
                  study with a heat pump in it is not an odd house. The heading
                  only when there is a group above it to be elsewhere *than*. */}
              {!naming && !noMatch && elsewhereMatches.length > 0 ? (
                <>
                  {hereMatches.length > 0 ? (
                    <Text style={styles.sectionLabel} accessibilityRole="header">
                      {searchingList ? `Elsewhere in the ${placeKind === 'home' ? 'house' : placeKind}` : 'Anything else'}
                    </Text>
                  ) : null}
                  {elsewhereMatches.map((suggestion) => (
                    <RecordRow
                      key={`else-${suggestion.name}`}
                      picture={drawn(suggestion)}
                      title={suggestion.name}
                      selected={name === suggestion.name}
                      onPress={() => choose(suggestion)}
                    />
                  ))}
                </>
              ) : null}
              {naming ? (
                <View style={styles.fields}>
                  <FieldBox
                    label={painting ? 'Which colour' : surfacing && finishType ? `${type} name` : 'Name'}
                    optional={surfacing && !!finishType}
                    value={name}
                    onChange={setName}
                    maxLength={80}
                    autoFocus={sameSort.length === 0}
                    accessibilityLabel={painting ? 'Which colour' : 'What is it'}
                  />
                  {sameSort.length > 0 ? (
                    <View>
                      <Text style={styles.sectionLabel} accessibilityRole="header">Or one already recorded</Text>
                      {sameSort.map((one) => (
                        <RecordRow
                          key={one.id}
                          picture={{ ...finishPicture(one), path: null }}
                          title={finishTitle(one)}
                          detail={finishRooms(one)}
                          onPress={() => onUseFinish!(one, room)}
                        />
                      ))}
                    </View>
                  ) : null}
                  {!painting && !finishType && start?.kind !== 'fitting' ? (
                    <View style={styles.field}>
                      <Text style={styles.label}>What sort of thing is it?</Text>
                      <View style={styles.chips}>
                        {KINDS.map((value) => (
                          <Chip
                            key={value}
                            label={THING_KIND_LABELS[value]}
                            on={kind === value}
                            onPress={() => setKind(value)}
                          />
                        ))}
                      </View>
                    </View>
                  ) : null}
                </View>
              ) : null}
            </ScrollView>
          </>
        ) : null}

        {/* ── 4. anything else ────────────────────────────────────────── */}
        {step === 'details' ? (
          <>
            <Text style={styles.question} accessibilityRole="header">{start?.finish ? 'Details' : 'Anything else?'}</Text>
            <ScrollView style={styles.scroll} contentContainerStyle={styles.fields} keyboardShouldPersistTaps="handled">
              {localUri ? (
                <View style={styles.previewRow}>
                  <Image source={{ uri: localUri }} style={styles.thumb} accessibilityLabel="The photo" />
                  <View style={styles.grow}>
                    {upload === 'failed' ? (
                      <>
                        <Text style={styles.words}>{"The photo didn't upload."}</Text>
                        <View style={styles.links}>
                          <LinkButton label="Try again" accessibilityLabel="Try the photo again" onPress={() => startUpload(localUri)} />
                          <LinkButton label="Leave it out" accessibilityLabel="Add it without the photo" onPress={withoutPhoto} />
                        </View>
                      </>
                    ) : (
                      <PhotoStatus upload={upload} reading={reading} />
                    )}
                  </View>
                </View>
              ) : null}
              <LabelStatus reading={reading} />

              {start?.finish ? (
                <FieldBox
                  label={painting ? 'Colour name' : `${type} name`}
                  value={name}
                  onChange={setName}
                  maxLength={80}
                />
              ) : null}
              <FieldBox
                label={surfacing || fitting ? 'Brand' : 'Make'}
                optional
                value={make}
                onChange={setMake}
                maxLength={80}
              />
              <FieldBox
                label={painting ? 'Colour code' : surfacing ? 'Colour or code' : 'Model'}
                optional
                code
                value={model}
                onChange={setModel}
                maxLength={80}
              />
              {/* Not asked for, but when the plate carried one it is shown in a
                  box, so it is checked and can be corrected rather than saved
                  unseen. The year made is the same. */}
              {!surfacing && (serial || (reading.state === 'read' && reading.filled.includes('serial'))) ? (
                <FieldBox label="Serial" optional code value={serial} onChange={setSerial} maxLength={80} />
              ) : null}
              {!surfacing && ((spec.manufactured ?? '') || (reading.state === 'read' && reading.filled.includes('year made'))) ? (
                <FieldBox
                  label="Year made"
                  optional
                  value={spec.manufactured ?? ''}
                  onChange={(v) => setSpec((all) => ({ ...all, manufactured: v }))}
                  maxLength={4}
                  keyboardType="number-pad"
                />
              ) : null}
              {painting && (swatch || specLine) ? (
                <View style={styles.specRow}>
                  {swatch ? (
                    <View
                      style={[styles.swatch, { backgroundColor: swatch }]}
                      accessibilityLabel={`Swatch ${swatch}`}
                    />
                  ) : null}
                  {specLine ? <Text style={[styles.words, styles.grow]} numberOfLines={2}>{specLine}</Text> : null}
                </View>
              ) : null}

              {surfacing ? (
                // A tin of paint takes nothing and is never serviced. What it
                // has instead is a surface, and in a room with two paints that
                // is the only thing telling them apart.
                <>
                  <FieldBox
                    label="Where did it go?"
                    optional
                    value={where}
                    onChange={setWhere}
                    maxLength={200}
                    accessibilityLabel="Where did it go"
                  />
                  <Text style={styles.hint}>
                    Such as {(painting ? ['main wall', 'ceiling'] : FINISH_AREAS[type].slice(0, 2)).join(' or ').toLowerCase()}.
                  </Text>
                </>
              ) : (
                <>
                  <FieldBox
                    label="A part you rebuy for it"
                    optional
                    value={takes}
                    onChange={setTakes}
                    maxLength={60}
                    accessibilityLabel="What it takes"
                  />
                  {fitting ? null : (
                    <View style={styles.field}>
                      <Text style={styles.label}>How often is it serviced?</Text>
                      <View style={styles.chips}>
                        <Chip label="Never" on={serviceDays === null} onPress={() => pickService(null)} />
                        {/* The item page's own list, so both say it in the same words. */}
                        {SERVICE_CYCLES.map((days) => (
                          <Chip
                            key={days}
                            label={`Every ${describeCycle(days)}`}
                            on={serviceDays === days}
                            onPress={() => pickService(days)}
                          />
                        ))}
                      </View>
                      {serviceDays !== null ? (
                        <DateField
                          label="Next service"
                          labelStyle={styles.dateLabel}
                          value={firstService}
                          onChangeValue={(next) => { setFirstService(next); setProblem(null); }}
                          pickerTitle="When is it next serviced?"
                        />
                      ) : null}
                    </View>
                  )}
                  <FieldBox
                    label="Notes"
                    optional
                    value={note}
                    onChange={setNote}
                    maxLength={1000}
                    multiline
                  />
                </>
              )}

              {/* The paperwork, at the moment somebody has it in their hand. */}
              {docPath ? (
                <RecordRow
                  picture={iconPicture('document')}
                  title={docLabel ?? ''}
                  accessory={(
                    <LinkButton
                      label="Remove"
                      accessibilityLabel="Remove the file"
                      onPress={() => {
                        setDocPath(null);
                        setDocLabel(null);
                      }}
                    />
                  )}
                />
              ) : (
                <OutlineButton
                  label="Attach a PDF"
                  accessibilityLabel="Attach a file"
                  icon="document"
                  full
                  disabled={busy || !pathPrefix}
                  onPress={attachDocument}
                />
              )}
            </ScrollView>
          </>
        ) : null}

        {problem ? <Text style={styles.problem} accessibilityRole="alert">{problem}</Text> : null}
        {already ? (
          <View style={styles.already}>
            <Text style={styles.words} accessibilityLiveRegion="polite">
              {room ?? wholePlace(placeKind)} already has {already.name}
            </Text>
            {onOpenThing ? (
              <LinkButton
                label="Open that one"
                accessibilityLabel={`Open the ${already.name} already recorded`}
                onPress={() => onOpenThing(already.id)}
              />
            ) : null}
          </View>
        ) : null}

        {/* ── the one control that moves ──────────────────────────────── */}
        {step === 'details' ? (
          <SolidButton
            // The one wait left, and it says what it is waiting on.
            label={saving ? 'Uploading the photo' : busy ? 'Adding' : `Add to ${placeName ?? room ?? wholePlace(placeKind).toLowerCase()}`}
            accessibilityLabel="Add it to the house"
            full
            disabled={busy || saving}
            onPress={() => { void submit(); }}
          />
        ) : skipping || (step === 'what' && noMatch && !naming) || (step === 'room' && noRoomMatch) ? null : (
          // Nothing matched, so the only thing to do is add it, and a dead
          // Next under the one live control is a choice that isn't one.
          <SolidButton label="Next" full disabled={noLeaving} onPress={next} />
        )}
      </View>
    </Modal>
  );
}

/** A paint's spec, with the keys nobody filled left out rather than stored empty. */
function cleanSpec(spec: ThingSpec): ThingSpec | undefined {
  const kept = Object.fromEntries(
    Object.entries(spec).filter(([, value]) => value && value.trim())
  );
  return Object.keys(kept).length ? kept : undefined;
}


/**
 * Beside the photo: where its upload and its reading have got to, in the
 * words of somebody who does not have to wait for either.
 */
function PhotoStatus({ upload, reading }: { upload: Upload; reading: Reading }) {
  const busy = upload === 'uploading' ? 'Sending the photo' : reading.state === 'reading' ? 'Reading the label' : null;
  if (upload === 'failed') return <Text style={styles.hint}>{"The photo didn't upload."}</Text>;
  if (busy) {
    return (
      <View style={styles.readingRow}>
        <ActivityIndicator size="small" color={Colors.primary} />
        <Text style={styles.hint}>{busy}. You can carry on.</Text>
      </View>
    );
  }
  if (reading.state === 'landed' || reading.state === 'read') return <Text style={styles.hint}>Label read</Text>;
  if (reading.state === 'failed') return <Text style={styles.hint}>{reading.words}</Text>;
  return <Text style={styles.hint}>Photo added</Text>;
}

/**
 * One line over the boxes saying where reading the label has got to.
 *
 * It names what it filled, because "read from the photo" over five boxes when
 * it managed two would have somebody trust three it never touched. While the
 * read is still out it says that adding it does not have to wait.
 */
function LabelStatus({ reading }: { reading: Reading }) {
  if (reading.state === 'reading') {
    return <Text style={styles.hint}>{"You can add it now, and check what was read on the item's page."}</Text>;
  }
  if (reading.state !== 'read') return null;
  return (
    <Text style={styles.hint}>
      {reading.filled.length
        ? `Read from the photo: ${reading.filled.join(', ')}. Check it against the label.`
        : 'The label said nothing more than the boxes already do.'}
    </Text>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: Colors.scrim },
  sheet: {
    // The app's column on a wide screen (AppColumn): a Modal is drawn over
    // the whole page, so the sheet keeps itself to the same width.
    width: '100%', maxWidth: 640, marginHorizontal: 'auto',
    position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '92%',
    backgroundColor: Colors.background,
    borderTopLeftRadius: Radius.sheet, borderTopRightRadius: Radius.sheet,
    paddingHorizontal: 20, paddingTop: Spacing.sm, gap: Spacing.md,
  },
  grab: { width: 36, height: 5, borderRadius: 3, backgroundColor: Colors.border, alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headTap: { minWidth: 64, height: MIN_TOUCH_TARGET, alignItems: 'flex-start', justifyContent: 'center' },
  headEnd: { alignItems: 'flex-end' },
  cancel: { fontSize: 16, fontWeight: Typography.semibold, color: Colors.primary },
  step: { fontSize: 15, lineHeight: 20, color: Colors.textMuted },
  question: {
    fontSize: Typography.title2, lineHeight: 29, letterSpacing: -0.3, fontWeight: Typography.bold, color: Colors.textPrimary,
  },
  words: { fontSize: 16, lineHeight: 22, color: Colors.textPrimary },
  dateLabel: {
    fontSize: 14, fontWeight: Typography.semibold, color: Colors.textPrimary, textTransform: 'none', letterSpacing: 0, marginTop: 8,
  },
  problem: { fontSize: Typography.subhead, lineHeight: 20, color: Colors.danger },
  hint: { fontSize: 15, lineHeight: 20, color: Colors.textMuted },
  label: { fontSize: 14, lineHeight: 19, fontWeight: Typography.semibold, color: Colors.textPrimary },
  grow: { flex: 1, minWidth: 0 },
  // The 4 at each side is room for a focused box's ring, which a scroller clips.
  scroll: { flexGrow: 0, marginHorizontal: -4, paddingHorizontal: 4 },
  fields: { gap: Spacing.lg, paddingVertical: 4 },
  field: { gap: 6 },
  searchRow: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingLeft: 13, minHeight: 52,
    backgroundColor: Colors.white, borderRadius: Radius.input, borderWidth: 1, borderColor: FIELD_LINE ?? Colors.border,
  },
  searchField: { flex: 1, minWidth: 0, minHeight: MIN_TOUCH_TARGET, fontSize: Typography.body, color: Colors.textPrimary },
  sectionLabel: { fontSize: 20, lineHeight: 26, fontWeight: Typography.bold, color: Colors.textPrimary, marginTop: Spacing.lg, marginBottom: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.xl },
  specRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  // The paint's own colour, not a hue the app spends; a line because most paint is a white.
  swatch: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, borderColor: Colors.border },
  readingRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  preview: { width: 120, height: 120, borderRadius: Radius.card, backgroundColor: Colors.sunken },
  thumb: { width: 62, height: 52, borderRadius: Radius.input, backgroundColor: Colors.sunken },
  // As tall as the chip it becomes, so the offer landing moves nothing.
  guessRow: { minHeight: MIN_TOUCH_TARGET, justifyContent: 'center' },
  already: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: Spacing.md },
});
