import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  ScrollView,
  Pressable,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { Text, TextInput } from '@snag/app-core/components/Text';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';

import SignedImage from '@snag/app-core/components/SignedImage';
import Icon from '@snag/app-core/components/Icon';
import ScreenHeader from '@snag/app-core/components/ScreenHeader';
import ConfirmDialog from '@snag/app-core/components/ConfirmDialog';
import DateField from '@snag/app-core/components/DateField';
import PhotoRemoveButton from '@snag/app-core/components/PhotoRemoveButton';
import PhotoViewer from '@snag/app-core/components/PhotoViewer';
import { openUrl } from '@snag/app-core/lib/openUrl';
import { Colors, FIELD_LINE, Fonts, Radius, Spacing, Typography, MIN_TOUCH_TARGET } from '@snag/app-core/constants/theme';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { useToast } from '@snag/app-core/hooks/useToast';
import { PHOTO_REFRESH_MS, useKeepCurrent } from '@snag/app-core/hooks/useKeepCurrent';
import { useKeyboardInset } from '@snag/app-core/hooks/useKeyboardInset';
import {
  coveredUntil, describeCycle, documentName, formatLooseDate,
  joinPaintAreas, paintAreas, parseLooseDate, serviceJobFor, swatchColour, thingHeadline, dayKey,
  formatDayFirst, labelOffers, labelOffersUpdate, partLine, type LabelOffer, type LabelReadingToCheck,
  type ProductFacts, type ProductLookup, wholePlace, areaWord,
} from '@snag/supabase-queries';
import {
  createSnag, deleteStoredFiles, deleteThing, getFileUrls, getLabelReadingsToCheck,
  getProductLookup, getSnags, getThing, readLabel, resolveLabelReading, setSnagStatus,
  updateSnag, updateThing, getThings,
} from '@snag/app-core/lib/supabase';
import { addPhotos, PhotoSource } from '@snag/app-core/lib/addPhotos';
import { deleteFileLater, keepFile, withoutPhoto, withPhotoBack } from '@snag/app-core/lib/photoEdits';
import { seam } from '@snag/integrations';
import AddDocumentSheet from '../components/AddDocumentSheet';
import { DocumentRecordRow, LooseFileRow } from '../components/DocumentRow';
import NoteSheet from '../components/NoteSheet';
import ItemView, { CodePanel, ServicePanel } from '../components/ItemView';
import PicturePage from '../components/PicturePage';
import { Foot, iconPicture, LinkButton, OutlineButton, RecordRow, Section, SolidButton } from '../components/RecordParts';
import MarkDoneSheet from '../components/MarkDoneSheet';
import { Chip } from '../components/DocumentFields';
import FieldBox from '../components/FieldBox';
import WorkDoneSheet from '../components/WorkDoneSheet';
import { noteInSpec, noteOf } from '../lib/notes';
import {
  historyOf, isWorkDone, itemPicture, ownerOf, subjectsOf,
} from '../lib/record';
import { fieldWords, isFinish, surfacesOf } from '../lib/finishes';
import { dueNow } from '../lib/upkeep';
import { keepWork } from '../lib/dates';
import { isVehicle } from '../lib/vehicles';
import { useVehicles } from '../hooks/useVehicles';
import Sheet from '@snag/app-core/components/Sheet';
import { documentsAt } from '../lib/documentsAt';
import { openFile } from '../lib/openFile';
import ComposeBar from '@snag/app-core/components/ComposeBar';
import LabelReadingCard from '../components/LabelReadingCard';
import PaintAreaSheet from '../components/PaintAreaSheet';
import ProductFactsCard from '../components/ProductFactsCard';
import { showAlert } from '@snag/app-core/lib/alert';
import { PrimaryButton } from '@snag/app-core/components/Grouped';
import { labelReadingEnabled } from '../lib/labelReading';
import { copyToClipboard } from '@snag/app-core/lib/clipboard';
import {
  CONSUMABLE_SPEC_FIELDS, FINISH_SPEC_FIELDS, RootStackParamList, SERVICE_CYCLES, Snag, Thing, ThingKind,
  HouseDocument,
} from '../types';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'ThingDetail'>;

/**
 * A thing's spec sheet.
 *
 * **A form, and deliberately so — this is a reversal.** It used to write every
 * row on blur and render only the fields somebody had already filled in, on the
 * argument that a page of blanks is homework and a Save button is a commitment
 * nobody makes. Lived with, it failed at both ends: nothing on screen ever said
 * a change had been kept (the rows called `patch` without its toast, so every
 * edit saved in total silence), and a page that shows only what it already has
 * never tells you what it could hold. So: every field the kind can answer is on
 * screen, empty or not, and one Save button commits the typed ones together and
 * says so.
 *
 * **Every field is named, but not every field is a box.** The ones nearly every
 * record leaves empty — the dates, a paint's sheen, tint and what's left — are
 * small pills at the foot of the card (`OFFERED_FIELDS`), which still say what
 * the record could hold without a box each saying it at full height. On a
 * paint, *Where it went* is a row of pills above the photos and the swatch is a
 * tile among them.
 *
 * **Taps are not in the form.** The kind chips, the room, the parts list,
 * photos and documents each still write on press. Those are single decisions
 * that are their own confirmation, and putting a dozen of them behind one
 * button is how sorting out a room becomes forty taps.
 *
 * Three things follow:
 *
 * - **A field is stacked — name above, box below, full width.** The old
 *   two-column row had nowhere to put a long answer: `MSZ-AP50VGK` and "Award
 *   Appliances" are exactly what somebody came here to read, and a right-aligned
 *   value in a flexed `<input>` both truncated them and overflowed the card.
 *   (On web an `<input>` keeps an intrinsic ~20-character width unless told
 *   `minWidth: 0`, so the row grew past its own container and spilled off the
 *   screen edge.)
 * - **Every value is tappable to copy**, and set in the mono face. These are
 *   strings people read aloud character by character or paste into a search
 *   box — `MSZ-AP50VGK`, `7BB 83/018` — and I/l/1 collapsing is a real cost
 *   when somebody is waiting on the other end of a phone.
 * - **The warranty is not a box.** Its date is on the receipt or the warranty
 *   itself, and is read from there (`coveredUntil`). One typed here before
 *   that keeps its box, so it can still be corrected or emptied.
 * - **A service interval does not schedule anything.** It writes `repeat_days`
 *   onto a snag, using the recurring mechanism the list already has. The moment
 *   there are two ways to schedule something in this app, neither is
 *   trustworthy — and this product has no notifications and never will.
 */

/** The rows every kind has, in the order somebody is asked for them. */
const DATE_FIELDS: { key: 'installedAt' | 'warrantyUntil'; label: string }[] = [
  { key: 'installedAt', label: 'Installed' },
  { key: 'warrantyUntil', label: 'Warranty until' },
];

/**
 * The year a unit was made, for the kinds with a plate. Read off the plate when
 * it prints one, typed otherwise — a fact about this unit, never looked up.
 */
const MADE_FIELDS: { key: string; label: string }[] = [{ key: 'manufactured', label: 'Year made' }];

/**
 * Fields nearly every record leaves empty, offered as a pill rather than a box.
 *
 * Counted on the live record in September 2026: across 17 appliances and 13
 * paints, the three dates and a paint's sheen, tint and what's left were filled
 * on one record in thirteen at most, and a box each was most of the card's
 * height. The pill still names the field, so the page still says everything it
 * can hold; a tap opens the box where it always sat, and one left empty goes
 * back to being a pill. A field holding a value is always a box.
 */
const OFFERED_FIELDS = new Set(['manufactured', 'installedAt', 'warrantyUntil', 'sheen', 'tint', 'leftOver']);

const isDateKey = (key: string): key is 'installedAt' | 'warrantyUntil' =>
  key === 'installedAt' || key === 'warrantyUntil';

/**
 * The dates a kind is asked. A paint is not asked when it went in: one paint in
 * thirteen had the date, and a tin is recorded for its colour and where it
 * went. The column is left alone, so a date already there is kept.
 */
const dateFieldsFor = (kind: ThingKind) =>
  kind === 'consumable'
    ? []
    : kind === 'finish' ? DATE_FIELDS.filter((field) => field.key !== 'installedAt') : DATE_FIELDS;

/** How often a lookup still under way is asked about again, while the page is open. */
const LOOKUP_POLL_MS = 8_000;

/** What the regime sheet is holding while it is open. */
type ServiceDraft = { days: number; by: string; first: string };

const addDays = (from: Date, days: number) =>
  new Date(from.getFullYear(), from.getMonth(), from.getDate() + days);

/** A local date as `YYYY-MM-DD`, which is what `parseLooseDate` answers in. */
const isoDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/**
 * Which kinds are asked what they take, and whether they need servicing.
 *
 * Paint takes nothing and is never serviced — showing it "the filter, the bulb,
 * the cartridge" and a rail of intervals is two whole sections of the sheet
 * asking questions about a tin of paint. The equivalent answer for paint is
 * already on the record: what's left, and where the tin is.
 */
/**
 * The typed half of a thing, as strings, while somebody is editing it.
 *
 * Dates live here in the words they were typed in ("Nov 2019") rather than as
 * ISO, so that what is on screen is what was entered; `parseLooseDate` runs at
 * Save, once, where a misreading can be reported next to the field that caused
 * it instead of arriving as a Postgres 22008.
 */
type Draft = {
  name: string;
  make: string;
  model: string;
  serial: string;
  notes: string;
  installedAt: string;
  warrantyUntil: string;
  spec: Record<string, string>;
};

function draftFrom(thing: Thing): Draft {
  return {
    name: thing.name ?? '',
    make: thing.make ?? '',
    model: thing.model ?? '',
    serial: thing.serial ?? '',
    notes: thing.notes ?? '',
    installedAt: formatLooseDate(thing.installedAt),
    warrantyUntil: formatLooseDate(thing.warrantyUntil),
    spec: { ...thing.spec },
  };
}

/** Which fields differ from what is stored. Empty means the Save button is off. */
function changedFields(thing: Thing, draft: Draft): string[] {
  const saved = draftFrom(thing);
  const keys: (keyof Draft)[] = [
    'name', 'make', 'model', 'serial', 'notes', 'installedAt', 'warrantyUntil',
  ];
  const changed: string[] = keys.filter(
    (k) => (draft[k] as string).trim() !== (saved[k] as string).trim()
  );
  const specKeys = new Set([...Object.keys(saved.spec), ...Object.keys(draft.spec)]);
  for (const key of specKeys) {
    if ((draft.spec[key] ?? '').trim() !== (saved.spec[key] ?? '').trim()) changed.push(`spec.${key}`);
  }
  return changed;
}

const KINDS_WITH_CONSUMABLES: ThingKind[] = ['appliance', 'fitting'];
const KINDS_WITH_SERVICING: ThingKind[] = ['appliance', 'fabric'];
/** A tin of paint has no serial number, and offering the row invents one. */
const KINDS_WITH_SERIAL: ThingKind[] = ['appliance', 'fitting', 'fabric'];

export default function ThingDetailScreen() {
  const navigation = useNavigation<Nav>();
  // Where this app meets the other two. Each is null, and its controls are not
  // drawn, until its seam is switched on.
  const shopping = seam('shopping');
  const report = seam('reportProblem');
  const handover = seam('handover');
  const { thingId } = useRoute<Route>().params;
  const { locations, properties } = useHousehold();
  const { showToast } = useToast();
  const { show } = useVehicles();
  const keyboard = useKeyboardInset();

  const [thing, setThingState] = useState<Thing | null>(null);
  const thingRef = useRef<Thing | null>(null);
  const setThing = useCallback((next: Thing | null) => {
    thingRef.current = next;
    setThingState(next);
  }, []);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [signedOnce, setSignedOnce] = useState(false);
  // Which photo is open full screen, or null. A rating plate is the whole
  // reason this tab exists and is unreadable in a 220px tile.
  const [viewing, setViewing] = useState<number | null>(null);
  /** Twelve chips stand down to one pill until somebody says otherwise. */
  const [roomOpen, setRoomOpen] = useState(false);
  const [service, setService] = useState<ServiceDraft | null>(null);
  /**
   * The repeating job on the list that services this thing, if any. The one
   * source for the cycle this page shows — see `serviceJobFor`.
   */
  const [serviceJob, setServiceJob] = useState<Snag | null>(null);
  /**
   * A label reading that landed after the walkthrough's *Add it* — kept by the
   * server, offered here, never written onto the record unseen.
   */
  const [labelCheck, setLabelCheck] = useState<LabelReadingToCheck | null>(null);
  const [labelRetrying, setLabelRetrying] = useState(false);
  /**
   * What the maker's own website says about this make and model, if it has
   * been looked up — kept per model, so every thing of that model shows it.
   */
  const [lookup, setLookup] = useState<ProductLookup | null>(null);
  const [consumableDraft, setConsumableDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [, setSaving] = useState(false);
  const savingRef = useRef(false);
  // The typed fields, as typed. Each is written when its box is left — and
  // anything still in a box when the page is left is written then — so there
  // is no Save to find and nothing to discard. Taps write on press, as ever.
  //
  // A ref beside the state, because the calendar fills a box and commits in
  // one gesture, before React has re-rendered with the new value.
  // The page is opened to read far more often than to edit, so a record that
  // has an answer in it opens as one: null until somebody presses Edit or Done.
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [partSheet, setPartSheet] = useState(false);
  const [noteSheet, setNoteSheet] = useState(false);
  /** *Add work done*, or *Mark done* on its service. */
  const [workSheet, setWorkSheet] = useState<'work' | 'service' | null>(null);
  /** The label just photographed is being read. */
  const [labelReading, setLabelReading] = useState(false);
  const [draft, setDraftState] = useState<Draft | null>(null);
  const draftRef = useRef<Draft | null>(null);
  const setDraft = useCallback((next: Draft | null | ((d: Draft | null) => Draft | null)) => {
    const value = typeof next === 'function' ? next(draftRef.current) : next;
    draftRef.current = value;
    setDraftState(value);
  }, []);
  const [confirmDelete, setConfirmDelete] = useState(false);
  /** Offered fields somebody has opened from their pill on this visit. */
  const [opened, setOpened] = useState<Set<string>>(() => new Set());
  /** The one just opened, which takes the cursor as its box appears. */
  const [justOpened, setJustOpened] = useState<string | null>(null);
  /** The swatch's hex, open as a box under the photos. */
  const [hexEditing, setHexEditing] = useState(false);
  /** Where it went: the place being changed, or null for another one. */
  const [areaSheet, setAreaSheet] = useState<{ index: number | null } | null>(null);

  /** The documents that are for this item. */
  const [documents, setDocuments] = useState<HouseDocument[]>([]);
  const refreshDocuments = useCallback(async () => {
    const at = thingRef.current?.propertyId;
    if (!at) return;
    setDocuments((await documentsAt(at)).filter((d) => d.things.some((t) => t.id === thingId)));
  }, [thingId]);
  const propertyId = thing?.propertyId;
  useEffect(() => { void refreshDocuments(); }, [propertyId, refreshDocuments]);
  // Back from a document, which may have been edited, moved or deleted there.
  useEffect(() => navigation.addListener('focus', refreshDocuments), [navigation, refreshDocuments]);

  /** Adding a document, or giving details to the file at `path`. */
  const [documentSheet, setDocumentSheet] = useState<{ path: string | null } | null>(null);
  /** The place's record: for what a document can be for, and what this is a part of. */
  const [placeThings, setPlaceThings] = useState<Thing[]>([]);
  useEffect(() => {
    if (!propertyId) return undefined;
    let live = true;
    Promise.resolve(getThings(propertyId)).then((rows) => { if (live) setPlaceThings(rows ?? []); }, () => {});
    return () => { live = false; };
  }, [propertyId]);
  function openDocumentSheet(path: string | null) {
    setDocumentSheet({ path });
    // The other items it might also be for. Without them it is still for this one.
  }

  const load = useCallback(async () => {
    try {
      const found = await getThing(thingId);
      // A boat, car or caravan has its own page, on Records.
      if (isVehicle(found)) {
        show(found);
        navigation.navigate('Main', { screen: 'House' });
        return;
      }
      setThing(found);
      setDraft(draftFrom(found));
      setPhotoUrls(await getFileUrls(found.photoPaths));
      setSignedOnce(true);
      // Never fatal: a page that cannot see the list still shows the record.
      if (KINDS_WITH_SERVICING.includes(found.kind)) {
        let open: Snag[] = [];
        try {
          open = (await getSnags({ propertyId: found.propertyId, status: ['open', 'doing'], kind: 'upkeep' })) ?? [];
        } catch {
          open = [];
        }
        setServiceJob(serviceJobFor(open, found.id));
      }
      // Never fatal either: a reading nobody can fetch leaves the record as it is.
      // Not asked at all while label reading is off (lib/labelReading.ts): a
      // card offering a reading, with a *Try again* that would read again, is
      // the feature coming back by another door.
      if (labelReadingEnabled()) {
        try {
          const waiting = await getLabelReadingsToCheck(found.propertyId);
          setLabelCheck(waiting.filter((one) => one.thingId === found.id).pop() ?? null);
        } catch {
          setLabelCheck(null);
        }
      } else {
        setLabelCheck(null);
      }
    } catch (err: any) {
      showAlert("Couldn't load that", err?.message ?? 'Please try again.');
    }
  }, [thingId, navigation, show]);

  useEffect(() => {
    load();
  }, [load]);

  /**
   * **The photos stay current while the page is open** — the job page's rule
   * (`useKeepCurrent`): a photo added or taken off on the other phone reaches
   * this one when the app comes back to the front and every half minute while
   * the page is showing. Only the photos and their links, merged into the
   * record on screen: the boxes are a draft over that record, and replacing the
   * whole of it could write the other phone's words back over somebody's own.
   * `photoSeq` keeps a read that started before this page's own photo write
   * from landing after it.
   */
  const photoSeq = useRef(0);
  const refreshPhotos = useCallback(async () => {
    if (navigation.isFocused && !navigation.isFocused()) return;
    const seq = ++photoSeq.current;
    try {
      const fresh = await getThing(thingId);
      const current = thingRef.current;
      if (seq !== photoSeq.current || !current) return;
      setThing({ ...current, photoPaths: fresh.photoPaths });
      // Merged rather than replaced, so a photo taken off a moment ago keeps
      // its link for *Undo* to put back.
      const urls = await getFileUrls(fresh.photoPaths);
      if (seq === photoSeq.current) setPhotoUrls((prev) => ({ ...prev, ...urls }));
    } catch {
      // The strip stays as it was.
    }
  }, [thingId, navigation, setThing]);
  useKeepCurrent(refreshPhotos, PHOTO_REFRESH_MS, busy || viewing !== null);

  // The lookup is keyed by the make and model, so it is read again whenever
  // either is changed — a corrected model number is a different model. Never
  // fatal: a page that cannot see what the maker says still shows the record.
  // Off with label reading (lib/labelReading.ts), which is what starts one.
  const lookupKinds = labelReadingEnabled() && !!thing
    && (KINDS_WITH_CONSUMABLES.includes(thing.kind) || KINDS_WITH_SERVICING.includes(thing.kind));
  const refreshLookup = useCallback(async () => {
    const current = thingRef.current;
    if (!current) return;
    try {
      setLookup(await getProductLookup(current.householdId, current.make, current.model));
    } catch {
      setLookup(null);
    }
  }, []);
  useEffect(() => {
    if (!lookupKinds) return;
    refreshLookup();
  }, [lookupKinds, thing?.id, thing?.make, thing?.model, refreshLookup]);

  // A lookup the label reader started when the plate was photographed is
  // usually still running when this page first opens. Asked about again while
  // it is, and never after — one small read, not a search.
  useEffect(() => {
    if (lookup?.status !== 'pending') return;
    const timer = setTimeout(refreshLookup, LOOKUP_POLL_MS);
    return () => clearTimeout(timer);
  }, [lookup, refreshLookup]);

  /**
   * **Leaving saves.** The page used to be a form with one Save button, and a
   * back gesture over typed words asked *Leave without saving?* — a question
   * with a wrong answer that loses work. Every box now writes when it is left,
   * and one still being typed in when the page goes is written on the way out.
   * A date no calendar has holds the page, with the words still in the box.
   */
  const saveRef = useRef<() => Promise<boolean>>(async () => true);
  useEffect(() => {
    const stop = navigation.addListener('beforeRemove', (e) => {
      const current = thingRef.current;
      if (!current || !draftRef.current || changedFields(current, draftRef.current).length === 0) return;
      e.preventDefault();
      saveRef.current().then((ok) => {
        if (ok) navigation.dispatch(e.data.action);
      });
    });
    return stop;
  }, [navigation]);

  // A reading with nothing left to offer — everything used, or everything it
  // said already on the record — ends itself, rather than a card with no rows.
  useEffect(() => {
    if (!thing || !labelCheck || labelCheck.status !== 'read' || !labelCheck.reading) return;
    const left = labelOffers(thing, labelCheck.reading);
    if (left.fill.length || left.differ.length || left.parts.length) return;
    const id = labelCheck.id;
    setLabelCheck(null);
    resolveLabelReading(id, 'used').catch(() => {});
  }, [thing, labelCheck]);

  /** *Use these* or *Use*: one `update_thing`, whichever boxes they are. */
  async function takeLabel(offers: LabelOffer[]) {
    await patch(labelOffersUpdate(offers), 'Saved');
    // The boxes on this page are a draft over the record, and a box left
    // holding the old value would write it back the moment it was left.
    const next = thingRef.current;
    if (!next) return;
    const fresh = draftFrom(next);
    setDraft((d) => {
      if (!d) return fresh;
      const merged: Draft = { ...d, spec: { ...d.spec } };
      for (const one of offers) {
        if (one.key === 'name' || one.key === 'make' || one.key === 'model' || one.key === 'serial') {
          merged[one.key] = fresh[one.key];
        } else {
          merged.spec[one.key] = fresh.spec[one.key] ?? '';
        }
      }
      return merged;
    });
  }

  async function dismissLabel() {
    if (!labelCheck) return;
    const id = labelCheck.id;
    setLabelCheck(null);
    try {
      await resolveLabelReading(id, 'dismissed');
    } catch (err: any) {
      showAlert("That didn't save", err?.message ?? 'Please try again.');
      await load();
    }
  }

  /**
   * Reads the photo again — a new read, counted like any other. Awaited here
   * because the page is open and the card says it is looking; the answer is
   * whatever the server kept, re-read, so the card and the waiting room
   * cannot disagree.
   */
  async function retryLabel() {
    if (!thing || !labelCheck || labelRetrying) return;
    setLabelRetrying(true);
    try {
      await readLabel(labelCheck.photoPath, thing.kind);
    } catch {
      // Its words are on the row the server kept, which the re-read shows.
    }
    try {
      const waiting = await getLabelReadingsToCheck(thing.propertyId);
      setLabelCheck(waiting.filter((one) => one.thingId === thing.id).pop() ?? null);
    } catch {
      // Leave the card as it was.
    } finally {
      setLabelRetrying(false);
    }
  }

  async function addFactPart(part: ProductFacts['parts'][number]) {
    if (!thing) return;
    await patch({ consumables: [...thing.consumables, partLine(part)] }, `${part.code} added`);
  }

  async function patch(update: Parameters<typeof updateThing>[1], toast?: string) {
    if (!thing || busy) return;
    setBusy(true);
    try {
      const next = await updateThing(thing.id, update);
      setThing(next);
      // A photo just added has no signed URL yet, and an <Image> pointed at
      // undefined is a silent blank rather than an error.
      if (next.photoPaths.some((path) => !photoUrls[path])) {
        setPhotoUrls(await getFileUrls(next.photoPaths));
      }
      if (toast) showToast(toast);
    } catch (err: any) {
      showAlert("That didn't save", err?.message ?? 'Please try again.');
      await load();
    } finally {
      setBusy(false);
    }
  }

  function edit(key: keyof Draft, value: string) {
    setDraft((d) => (d ? { ...d, [key]: value } : d));
  }

  function editSpec(key: string, value: string) {
    setDraft((d) => (d ? { ...d, spec: { ...d.spec, [key]: value } } : d));
  }

  /**
   * Everything typed, in one write.
   *
   * Only the changed keys are sent. `update_thing` treats a null argument as
   * "leave it alone" and reads the clear list for "make it null", so sending an
   * untouched field as an empty string would be the difference between not
   * saying anything and saying nothing is there.
   */
  async function save(): Promise<boolean> {
    const thing = thingRef.current;
    const draft = draftRef.current;
    if (!thing || !draft) return true;
    if (savingRef.current) return false;
    const changed = changedFields(thing, draft);
    if (changed.length === 0) return true;

    const update: Parameters<typeof updateThing>[1] = {};
    const text = (v: string) => (v.trim() === '' ? null : v.trim());

    if (changed.includes('name')) update.name = text(draft.name);
    if (changed.includes('make')) update.make = text(draft.make);
    if (changed.includes('model')) update.model = text(draft.model);
    if (changed.includes('serial')) update.serial = text(draft.serial);
    if (changed.includes('notes')) update.notes = text(draft.notes);

    for (const field of DATE_FIELDS) {
      if (!changed.includes(field.key)) continue;
      const typed = draft[field.key].trim();
      if (typed === '') {
        update[field.key] = null;
        continue;
      }
      const parsed = parseLooseDate(typed);
      if (parsed === undefined) {
        // The column is a real date, so an unparsed answer would come back as a
        // Postgres 22008 to somebody who answered correctly. Nothing is written.
        showAlert(
          `Couldn't read the ${field.label.toLowerCase()} date`,
          'Try a year, a month and a year, or a full date — "2019", "Nov 2019", "8 Nov 2019".'
        );
        return false;
      }
      update[field.key] = parsed;
    }

    const specChanges = changed.filter((k) => k.startsWith('spec.')).map((k) => k.slice(5));
    const spec: Record<string, string> = {};
    const clearSpec: string[] = [];
    for (const key of specChanges) {
      const value = (draft.spec[key] ?? '').trim();
      if (value === '') clearSpec.push(key);
      else spec[key] = value;
    }
    if (Object.keys(spec).length > 0) update.spec = spec;
    if (clearSpec.length > 0) update.clearSpec = clearSpec;

    savingRef.current = true;
    setSaving(true);
    try {
      const next = await updateThing(thing.id, update);
      setThing(next);
      // Only the boxes that were written come back from the row: another box
      // may have been typed into while this one was on its way.
      setDraft((d) => {
        if (!d) return draftFrom(next);
        const fresh = draftFrom(next);
        const merged: Draft = { ...d, spec: { ...d.spec } };
        for (const key of changed) {
          if (key.startsWith('spec.')) merged.spec[key.slice(5)] = fresh.spec[key.slice(5)] ?? '';
          else (merged as any)[key] = (fresh as any)[key];
        }
        return merged;
      });
      showToast('Saved');
      return true;
    } catch (err: any) {
      // The draft is left exactly as typed — the words are the only copy.
      showAlert("That didn't save", err?.message ?? 'Please try again.');
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }
  saveRef.current = save;
  const commit = () => { void save(); };

  function openOffer(key: string) {
    setOpened((prev) => new Set(prev).add(key));
    setJustOpened(key);
  }

  /** An offered field left with nothing in it goes back to being a pill. */
  function leaveOffer(key: string) {
    if (!OFFERED_FIELDS.has(key)) return;
    const d = draftRef.current;
    const typed = isDateKey(key) ? d?.[key] : d?.spec[key];
    if ((typed ?? '').trim() !== '') return;
    setOpened((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
    // Or a label reading that fills it later would bring its box back
    // taking the cursor from wherever somebody was typing.
    setJustOpened((current) => (current === key ? null : current));
  }

  /**
   * Where a paint went, written the moment a place is chosen: a tap writes
   * when it is pressed. `notes` is also in the draft, so the draft takes the
   * new line too, or leaving the page would write the old one back.
   */
  async function writeAreas(next: string[], toast: string) {
    setAreaSheet(null);
    await patch({ notes: joinPaintAreas(next) }, toast);
    const fresh = thingRef.current;
    if (fresh) setDraft((d) => (d ? { ...d, notes: fresh.notes ?? '' } : d));
  }

  /**
   * Photos and documents write the moment they land, never via Save.
   *
   * The bytes are already in storage by then — deferring the row that points at
   * them is how you get an orphaned file nobody can reach, and a back-swipe
   * between the upload and the Save would do exactly that.
   */
  /**
   * Several photographs, one control, one write.
   *
   * **One write at the end, never one per photograph.** `patch` is a round trip
   * and a toast each time, so eight photographs would be eight writes, eight
   * re-reads and eight toasts stacking up over a page somebody is watching.
   *
   * **Uploaded one after another, not all at once.** Each one is decoded,
   * resized and re-encoded before it is sent, and doing that to eight images
   * in parallel on a phone browser is the most memory-hungry thing this app
   * could be asked to do — eight simultaneous uploads on a household
   * connection is also how the request deadlines start firing.
   *
   * **What arrived is kept.** Six uploaded and two refused means six added and
   * a sentence about the two, not nothing added and an error — the same rule
   * the PDF export follows for a photograph that will not come, and the paste
   * screen follows for a write that fails part way.
   */
  async function attachPhotos(source: PhotoSource): Promise<string[]> {
    if (!thing || busy) return [];
    let kept: string[] = [];
    setBusy(true);
    try {
      // The thing's own household's folder, not the home being shown: a link
      // can open a thing at the bach while the app is showing the house, and a
      // file in the wrong folder is one the bach's people cannot open.
      await addPhotos(thing.householdId, async (added) => {
        // From the paths as they are now, not as the page last read them, so a
        // photo the other phone added or took off meanwhile stays that way.
        photoSeq.current += 1;
        const fresh = await getThing(thing.id);
        await patch(
          { photoPaths: [...fresh.photoPaths, ...added] },
          added.length === 1 ? 'Photo added' : `${added.length} photos added`,
        );
        kept = added;
      }, source);
    } finally {
      setBusy(false);
    }
    return kept;
  }

  /**
   * *Photograph the label*, for an item with no make or model: the photo is
   * kept, then read, and what it says arrives as the card that is checked
   * before anything is written. With reading off, the boxes open instead.
   */
  async function photographLabel() {
    if (!thing) return;
    const [path] = await attachPhotos('camera');
    if (!path) return;
    if (!labelReadingEnabled()) {
      setEditing(true);
      return;
    }
    setLabelReading(true);
    let words = "Couldn't read that label. Type the details in instead.";
    try {
      await readLabel(path, thing.kind);
    } catch (err: any) {
      words = err?.message ?? words;
    }
    // What the server kept is what the card shows, so the two cannot disagree.
    const waiting = await getLabelReadingsToCheck(thing.propertyId).catch(() => []);
    const check = waiting.filter((one) => one.thingId === thing.id).pop() ?? null;
    setLabelCheck(check);
    setLabelReading(false);
    if (!check) showToast(words);
  }

  /**
   * One photo off, at once, with *Undo* on the toast. The job page does the
   * same through the same helpers (`lib/photoEdits.ts`): the row is written
   * now, from the paths as they are now, so it is gone for everyone; the file
   * waits until Undo can no longer want it. It used to stay in the bucket for
   * ever, with nothing pointing at it.
   */
  async function removePhoto(path: string) {
    if (!thing || busy) return;
    const id = thing.id;
    setBusy(true);
    try {
      photoSeq.current += 1;
      const fresh = await getThing(id);
      const index = fresh.photoPaths.indexOf(path);
      const current = thingRef.current;
      if (index < 0) {
        // Already taken off, on the other phone.
        if (current) setThing({ ...current, photoPaths: fresh.photoPaths });
        return;
      }
      const next = await updateThing(id, { photoPaths: withoutPhoto(fresh.photoPaths, path) });
      setThing(next);
      deleteFileLater(path);
      showToast('Photo removed', {
        label: 'Undo',
        onPress: () => { void undoRemovePhoto(id, path, index); },
      });
    } catch (err: any) {
      showAlert("Couldn't remove that", err?.message ?? 'Please try again.');
    } finally {
      setBusy(false);
    }
  }

  /** The photo back where it was — see the job page's `undoRemovePhoto`. */
  async function undoRemovePhoto(id: string, path: string, index: number) {
    keepFile(path);
    photoSeq.current += 1;
    setBusy(true);
    try {
      const fresh = await getThing(id);
      setThing(await updateThing(id, { photoPaths: withPhotoBack(fresh.photoPaths, path, index) }));
    } catch (err: any) {
      // Not back on the row, so nothing points at the file: let it go after all.
      deleteFileLater(path);
      showAlert("Couldn't put that back", err?.message ?? 'Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function removeDocument(path: string) {
    if (!thing) return;
    await patch({ documentPaths: thing.documentPaths.filter((p) => p !== path) }, 'Document removed');
  }

  async function copy(label: string, value: string) {
    const ok = await copyToClipboard(value);
    showToast(ok ? `${label} copied` : value);
  }

  async function addConsumable() {
    const item = consumableDraft.trim();
    if (!item || !thing) return;
    setConsumableDraft('');
    await patch({ consumables: [...thing.consumables, item] }, 'Added');
  }

  /**
   * The cart beside a part: onto the shopping list, which is Snag's.
   *
   * Drawn only while the `shopping` seam is on. What it does there — ask for an
   * open job already waiting on the part, then file a small job carrying it —
   * is the port's (`packages/integrations/ports.ts`), because it writes a job
   * this app does not show.
   */
  async function addToShoppingList(item: string) {
    if (!thing || busy || !shopping) return;
    setBusy(true);
    try {
      const result = await shopping.addPart(thing, item, `${thingHeadline(thing)} — ${item}`);
      if (result.status === 'already') showToast(`${item} is already on the shopping list`);
      else if (result.status === 'added') showToast(`${item} is on the shopping list`);
      else {
        showAlert(
          'The job is in Snag, the part is not',
          `${result.reason} Open the job in Snag and add ${item} to what it needs.`
        );
      }
    } catch (err: any) {
      showAlert("Couldn't add that", err?.message ?? 'Please try again.');
    } finally {
      setBusy(false);
    }
  }

  /**
   * Something wrong with this thing, filed through the capture bar into Snag.
   * Nothing exists until it is sent. Drawn only while the `reportProblem` seam
   * is on.
   */
  const [reporting, setReporting] = useState(false);
  async function fileReport(input: { photoPaths: string[]; description: string | null }) {
    if (!thing || !report) return;
    const snag = await report.file(thing, input);
    setReporting(false);
    showToast('Added to Snag', { label: 'Open', onPress: () => openUrl(report.jobUrl(snag.id)) });
  }

  /**
   * Opening the regime sheet, filled in with whatever is already arranged.
   *
   * A default cycle rather than nothing selected: somebody who pressed
   * *Schedule service* has already said they want one, and making them pick
   * from four before anything is on screen is the rail this replaced.
   */
  function openService(suggested?: number) {
    if (!thing) return;
    const days = suggested ?? serviceJob?.repeatDays ?? thing.serviceDays ?? 180;
    setService({
      days,
      by: thing.spec.servicedBy ?? '',
      first: serviceJob?.dueAt
        ? formatDayFirst(dayKey(serviceJob.dueAt))
        : formatLooseDate(isoDate(addDays(new Date(), days))),
    });
  }

  /**
   * The whole arrangement, in one press.
   *
   * Two writes, and both matter. The cycle and who does it go on the *thing*,
   * because that is a fact about the appliance that outlives any one job. The
   * job itself goes on the *list*, because the list is the only place this app
   * ever tells anybody anything — there are no notifications and there never
   * will be, so a service regime that lived only on the thing's page would be a
   * note to somebody who is not looking at it.
   *
   * The date and the repeat are passed to `create_snag` rather than set
   * afterwards: setting a due date through `update_snag` is one of the four
   * things that start a job, and a service due in six months would go on the
   * list marked *Doing* today.
   */
  async function scheduleService() {
    if (!thing || !service || busy) return;
    const first = parseLooseDate(service.first.trim());
    if (service.first.trim() !== '' && first === undefined) {
      showAlert(
        "Couldn't read that date",
        'Try a month and a year, or a full date — "Mar 2027", "14 Mar 2027".'
      );
      return;
    }
    const due = first ?? isoDate(addDays(new Date(), service.days));
    const by = service.by.trim();

    setBusy(true);
    try {
      const next = await updateThing(thing.id, {
        serviceDays: service.days,
        ...(by ? { spec: { servicedBy: by } } : { clearSpec: ['servicedBy'] }),
      });
      setThing(next);
      if (serviceJob) {
        // **Edit the job that exists, never file a second.** Pressing this
        // used to create a new repeating job every time, so changing the cycle
        // left the old one running beside the new.
        const dueAt = new Date(`${due}T00:00:00`).toISOString();
        const change: Parameters<typeof updateSnag>[1] = {};
        if (serviceJob.repeatDays !== service.days) change.repeatDays = service.days;
        if (!serviceJob.dueAt || dayKey(serviceJob.dueAt) !== due) change.dueAt = dueAt;
        let updated = serviceJob;
        if (Object.keys(change).length > 0) {
          updated = await updateSnag(serviceJob.id, change);
          // A date or a repeat is one of the things that start a job, and
          // rearranging a service is not starting it: put it back as it was.
          if (serviceJob.status === 'open' && updated.status === 'doing') {
            updated = await setSnagStatus(serviceJob.id, 'open');
          }
        }
        setServiceJob(updated);
        setService(null);
        showToast(`Saved. Serviced every ${describeCycle(service.days)}`);
        return;
      }
      const created = await createSnag({
        propertyId: next.propertyId,
        room: next.room,
        description: `Service the ${thingHeadline(next).toLowerCase()}${by ? `, ${by}` : ''}`,
        thingId: next.id,
        dueAt: due,
        repeatDays: service.days,
      });
      setServiceJob(created);
      setService(null);
      showToast(`Saved. Serviced every ${describeCycle(service.days)}`);
    } catch (err: any) {
      showAlert("Couldn't set that up", err?.message ?? 'Please try again.');
    } finally {
      setBusy(false);
    }
  }

  /**
   * Stops the regime — on the thing **and on the list**.
   *
   * It used to stop only the thing's own column, so the repeating job went on
   * coming round for ever after somebody had said it was no longer serviced.
   * The job is finished rather than deleted: its notes are the appliance's
   * history, and a finished job keeps them where *Also said about…* can find
   * them. The repeat is cleared first, or finishing would roll it forward.
   */
  async function stopService() {
    if (!thing) return;
    setService(null);
    if (serviceJob) {
      try {
        await updateSnag(serviceJob.id, { repeatDays: null });
        await setSnagStatus(serviceJob.id, 'done');
        setServiceJob(null);
      } catch (err: any) {
        showAlert("Couldn't remove the service dates", err?.message ?? 'Please try again.');
        return;
      }
    }
    await patch(
      { serviceDays: null, clearSpec: ['servicedBy'] },
      'Service dates removed',
    );
  }

  /** Closes *Add* before opening what was chosen from it. */
  function add(run: () => void) {
    setAdding(false);
    run();
  }

  /** The boxes write as they are left; one that cannot be saved keeps the form up. */
  async function closeEdit() {
    if (await save()) setEditing(false);
  }

  async function handleDelete() {
    if (!thing) return;
    setConfirmDelete(false);
    try {
      const files = [...thing.photoPaths, ...thing.documentPaths];
      await deleteThing(thing.id);
      // Photos and paperwork both: a manual left in the bucket is the same
      // orphan as a photo, and harder to spot because nothing lists it.
      await deleteStoredFiles(files);
      showToast('Removed from the record');
      navigation.goBack();
    } catch (err: any) {
      showAlert("Couldn't remove that", err?.message ?? 'Please try again.');
    }
  }

  if (!thing) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={Colors.primary} />
      </View>
    );
  }

  const words = fieldWords(thing.kind);
  const kindOfPlace = properties?.find((p) => p.id === thing.propertyId)?.kind;
  const isPaint = thing.kind === 'finish';
  // A paint's hex is not a box in the card: it is the swatch tile among the
  // photos and a line of text under them.
  const specFields = isPaint
    ? FINISH_SPEC_FIELDS.filter((field) => field.key !== 'hex')
    : thing.kind === 'consumable'
      ? CONSUMABLE_SPEC_FIELDS
      : KINDS_WITH_SERIAL.includes(thing.kind) ? MADE_FIELDS : [];
  const dateFields = dateFieldsFor(thing.kind)
    .filter((field) => field.key !== 'warrantyUntil' || !!thing.warrantyUntil || !!draft?.warrantyUntil.trim());
  // Every field the kind can answer is named on screen, empty or not. It used
  // to show only what was filled in, with the rest behind an "Add a detail" row
  // — which reads as tidy and is why nobody could tell what the record could
  // hold. The rarely used ones are named by a pill instead of a box.
  const shown = (key: string) => {
    if (!OFFERED_FIELDS.has(key) || opened.has(key)) return true;
    const saved = isDateKey(key) ? thing[key] : thing.spec[key];
    const typed = isDateKey(key) ? draft?.[key] : draft?.spec[key];
    return (saved ?? '').trim() !== '' || (typed ?? '').trim() !== '';
  };
  const offered = [...specFields, ...dateFields].filter((field) => !shown(field.key));

  // ── Reading it ──
  // Reading is what the page opens on. The boxes stay mounted behind it, so a
  // half-typed draft and leaving-saves work whichever is showing.
  const facts: { label: string; value: string; copy?: boolean }[] = [];
  if (KINDS_WITH_SERIAL.includes(thing.kind) && thing.serial?.trim()) {
    facts.push({ label: 'Serial number', value: thing.serial.trim(), copy: true });
  }
  for (const field of specFields) {
    const value = (thing.spec[field.key] ?? '').trim();
    if (value) facts.push({ label: field.label, value, copy: field.key === 'tint' });
  }
  const cover = coveredUntil(thing, documents);
  const picture = itemPicture(thing);
  /** The boat, car or caravan it is a part of, which stands where a room would. */
  const owner = ownerOf(thing, placeThings);
  /** Where it is, said under its name: its room, and what a finish is on there. */
  const place = owner ? thingHeadline(owner)
    : thing.room ?? wholePlace(kindOfPlace);
  const surfaces = isFinish(thing) ? surfacesOf(thing) : '';
  const where = surfaces && surfaces !== thingHeadline(thing)
    ? `${place}, ${surfaces[0].toLowerCase()}${surfaces.slice(1)}` : place;
  const nameless = (thing.kind === 'appliance' || thing.kind === 'fitting')
    && !thing.make?.trim() && !thing.model?.trim() && !labelCheck;
  // Work somebody typed in is the item's history, not its paperwork.
  const papers = documents.filter((d) => !isWorkDone(d));
  const pills = offered.length > 0 ? (
    <View style={styles.chips}>
      {offered.map((field) => (
        <Pressable
          key={field.key}
          onPress={() => openOffer(field.key)}
          style={styles.offerTap}
          accessibilityRole="button"
          accessibilityLabel={`Add ${field.label.toLowerCase()}`}
        >
          <Icon name="add" size={16} color={Colors.primary} />
          <Text style={styles.offerLabel}>{field.label}</Text>
        </Pressable>
      ))}
    </View>
  ) : null;

  // Read off the draft, so the tile and the line under it answer while the hex
  // is being typed.
  const hexTyped = (draft?.spec.hex ?? thing.spec.hex ?? '').trim();
  const swatch = isPaint ? swatchColour({ hex: hexTyped }) : null;
  const areas = isPaint ? paintAreas(thing.notes) : [];
  const editingArea = areaSheet && areaSheet.index !== null ? areas[areaSheet.index] ?? null : null;

  return (
    <View style={styles.flex}>
      {editing ? null : (
        <PicturePage
          picture={picture}
          url={photoUrls[picture.path ?? '']}
          onPicture={photoUrls[picture.path ?? ''] ? () => setViewing(0) : undefined}
          title={thingHeadline(thing)}
          detail={where}
          onDetail={() => {
            if (owner) {
              show(owner);
              navigation.navigate('Main', { screen: 'House' });
            } else navigation.navigate('HouseRoom', { room: thing.room });
          }}
          onEdit={() => setEditing(true)}
          editLabel="Edit the details"
          footer={(
            <Foot hint="Photos, documents or notes">
              <SolidButton
                label="Add"
                onPress={() => setAdding(true)}
                accessibilityLabel={`Add to ${thingHeadline(thing)}`}
              />
            </Foot>
          )}
        >
          <CodePanel thing={thing} words={words} onCopy={copy} />
          {nameless ? (
            <View style={styles.missing}>
              <Text style={styles.missingTitle}>Add its make and model</Text>
              <Text style={styles.none}>{"You'll need them for parts, repairs and warranty claims."}</Text>
              {labelReading ? (
                <View style={styles.reading}>
                  <ActivityIndicator color={Colors.primary} />
                  <Text style={styles.none}>Reading the label</Text>
                </View>
              ) : (
                <View style={styles.missingButtons}>
                  <SolidButton label="Photograph the label" icon="camera" full disabled={busy} onPress={photographLabel} />
                  <OutlineButton label="Type them in" full onPress={() => setEditing(true)} />
                </View>
              )}
            </View>
          ) : null}
          {serviceJob && dueNow(serviceJob) ? (
            <ServicePanel job={serviceJob} onDone={() => setWorkSheet('service')} />
          ) : null}
        {labelCheck ? (
          <LabelReadingCard
            check={labelCheck}
            thing={thing}
            busy={busy}
            retrying={labelRetrying}
            onUse={takeLabel}
            onAddPart={(item) => patch({ consumables: [...thing.consumables, item] }, 'Added')}
            onDismiss={dismissLabel}
            onRetry={retryLabel}
          />
        ) : null}

        {/* ── Where it came from ──
            The payoff for recording a renovation at all, and the reason the
            record is worth keeping: three years on, nobody asks what the
            laundry cost — they ask what the model number of the machine is and
            whether it is still under warranty. This row is the door back to the
            job that installed it, where the invoice is attached to the quote
            that bought it.

            `on delete set null`, never cascade: deleting the record of the
            renovation must not delete the washing machine. The × is a sibling
            of the door rather than its child, as everywhere else. */}
        {handover && thing.projectId && thing.projectName ? (
          <View style={styles.fromRow}>
            <Pressable
              onPress={() => openUrl(handover.projectUrl(thing.projectId!))}
              style={styles.from}
              accessibilityRole="button"
              accessibilityLabel={`Installed during ${thing.projectName}`}
            >
              <View style={styles.fromTitles}>
                <Text style={styles.fromKey}>Installed during</Text>
                <Text style={styles.fromName} numberOfLines={1}>
                  {thing.projectName}
                  {thing.projectFinishedOn ? `, ${formatLooseDate(thing.projectFinishedOn)}` : ''}
                </Text>
              </View>
              <Icon name="chevron-forward" size="sm" color={Colors.primary} />
            </Pressable>
            <Pressable
              onPress={() => patch({ projectId: null }, 'Unlinked')}
              style={styles.fromClear}
              accessibilityRole="button"
              accessibilityLabel="Not from that job"
            >
              <Icon name="close" size="sm" color={Colors.textMuted} />
            </Pressable>
          </View>
        ) : null}
          <ItemView
            thing={thing}
            service={serviceJob}
            cover={cover}
            history={historyOf(thing, documents, serviceJob)}
            labelFacts={facts}
            onCopy={copy}
            onDocument={(documentId) => navigation.navigate('DocumentDetail', { documentId })}
            onNote={() => setNoteSheet(true)}
            onCart={shopping ? addToShoppingList : undefined}
          />
        {/* ── what the maker says ──────────────────────────────────────
            Beside what it takes and how it is serviced, because those are the
            two things it answers — and each of its offers writes into one of
            the two sections under it. */}
        {lookupKinds ? (
          <ProductFactsCard
            thing={thing}
            lookup={lookup}
            busy={busy}
            onOpen={openUrl}
            onAddPart={addFactPart}
            onService={(days) => openService(days)}
          />
        ) : null}
          <Section title="Documents and photos">
        {thing.photoPaths.length > (picture.path ? 1 : 0)
          || (signedOnce && thing.photoPaths.some((path) => !photoUrls[path])) ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.photoStrip}>
            {thing.photoPaths.map((path, i) => (
              <React.Fragment key={path}>
                <View style={styles.photoWrap}>
                  {/* Opening and removing are siblings, never nested: a
                      Pressable inside a Pressable is a coin toss about which
                      one gets the tap. The × is drawn after, so it wins its
                      own 48pt corner and nothing else. */}
                  <Pressable
                    onPress={() => setViewing(i)}
                    disabled={!photoUrls[path]}
                    accessibilityRole="imagebutton"
                    accessibilityLabel="Open this photo"
                  >
                    <SignedImage uri={photoUrls[path]} style={styles.photo} resizeMode="cover" />
                  </Pressable>
                  {/* Removing is in the viewer; a photo that will not open
                      keeps the × here, since it has no viewer to open. */}
                  {signedOnce && !photoUrls[path] ? (
                    <PhotoRemoveButton onPress={() => removePhoto(path)} disabled={busy} />
                  ) : null}
                </View>
              </React.Fragment>
            ))}
          </ScrollView>
        ) : null}
            {papers.map((document) => (
              <DocumentRecordRow
                key={document.id}
                document={document}
                hideFor
                onPress={() => navigation.navigate('DocumentDetail', { documentId: document.id })}
              />
            ))}
            {/* Kept before documents had details. */}
            {thing.documentPaths.map((path) => (
              <LooseFileRow
                key={path}
                path={path}
                thing={null}
                onOpen={() => openFile(path)}
                onDetails={() => openDocumentSheet(path)}
                trailing={(
                  <Pressable
                    onPress={() => removeDocument(path)}
                    style={styles.docRemove}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${documentName(path)}`}
                  >
                    <Icon name="close" size="sm" color={Colors.textMuted} />
                  </Pressable>
                )}
              />
            ))}
            {papers.length + thing.documentPaths.length === 0 ? (
              <Text style={styles.none}>Such as the receipt, the warranty or the manual.</Text>
            ) : null}
          </Section>
          {report ? (
            <Section title="Something wrong?">
              <OutlineButton label="Report a problem" icon="wrench" full onPress={() => setReporting(true)} />
            </Section>
          ) : null}
        </PicturePage>
      )}

      {/* Mounted while reading, and not drawn: the draft and leaving-saves
          belong to these boxes whichever view is up. */}
      <View style={[styles.flex, !editing && styles.hidden]}>
        <ScreenHeader
          title="Edit details"
          onBack={closeEdit}
          rightSlot={(
            <Pressable
              onPress={closeEdit}
              style={styles.doneTap}
              accessibilityRole="button"
              accessibilityLabel="Done editing the details"
            >
              <Text style={styles.doneLabel}>Done</Text>
            </Pressable>
          )}
        />
      <ScrollView
        contentContainerStyle={[styles.content, keyboard > 0 && { paddingBottom: keyboard + Spacing.lg }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.rows}>
          {/* No example values in any of these boxes.
              A grey "7A204871" in the Serial box and "Nov 2019" in Installed do
              not read as prompts — they read as a serial number and a date
              somebody already entered, on a page whose entire job is to be
              believed in a shop eight months later. The uppercase label above
              each box already says what it wants, and an empty box that looks
              empty is the whole point of the reversal that put them all on
              screen. */}
          <Field label="Name" value={draft?.name ?? ''} onChange={(v) => edit('name', v)} onBlur={commit} />
          <Field label={words.make} value={draft?.make ?? ''} onChange={(v) => edit('make', v)} onBlur={commit} />
          <Field
            label={words.model}
            value={draft?.model ?? ''}
            mono
            onCopy={copy}
            savedValue={thing.model}
            onChange={(v) => edit('model', v)}
            onBlur={commit}
          />
          {KINDS_WITH_SERIAL.includes(thing.kind) ? (
            <Field
              label="Serial number"
              value={draft?.serial ?? ''}
              mono
              onCopy={copy}
              savedValue={thing.serial}
              onChange={(v) => edit('serial', v)}
              onBlur={commit}
            />
          ) : null}

          {specFields.filter((field) => shown(field.key)).map((field) => (
            <Field
              key={field.key}
              label={field.label}
              value={draft?.spec[field.key] ?? ''}
              mono={field.key === 'tint'}
              onCopy={field.key === 'tint' ? copy : undefined}
              savedValue={thing.spec[field.key] ?? null}
              onChange={(v) => editSpec(field.key, v)}
              onBlur={() => { commit(); leaveOffer(field.key); }}
              autoFocus={justOpened === field.key}
            />
          ))}

          {/* A calendar beside the box rather than instead of it. "Nov 2019"
              and "1998" are honest answers for a villa's wiring that no picker
              can express, and `formatLooseDate` declines to show back a day it
              would have had to invent — so the typed half is not a fallback.
              Still inside the one-Save form: the calendar fills the box, it
              does not write. */}
          {dateFields.filter((field) => shown(field.key)).map((field) => (
            <DateField
              key={field.key}
              label={field.label}
              value={draft?.[field.key] ?? ''}
              onChangeValue={(v) => edit(field.key, v)}
              onBlur={commit}
              onLeaveEmpty={() => leaveOffer(field.key)}
              autoFocus={justOpened === field.key}
              pickerTitle={field.label}
            />
          ))}

        {/* ── Where it went ──
            Said beside the room while reading; changed here. Each opens the
            sheet to change it, and the last adds another. */}
        {isPaint ? (
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Where it went</Text>
            <View style={styles.chips}>
              {areas.map((area, index) => (
                <Chip
                  key={`${area}-${index}`}
                  label={area}
                  on
                  onPress={() => setAreaSheet({ index })}
                  accessibilityLabel={`Where it went: ${area}. Change`}
                />
              ))}
              <Chip
                label={areas.length > 0 ? 'Add another' : 'Add a surface'}
                on={false}
                onPress={() => setAreaSheet({ index: null })}
                accessibilityLabel={areas.length > 0 ? 'Add another place it went' : 'Add where it went'}
              />
            </View>
          </View>
        ) : null}
          {/* A paint's note is *Where it went*, above. */}
          {isPaint ? null : (
            <Field
              label={words.notes}
              value={draft?.notes ?? ''}
              multiline
              onChange={(v) => edit('notes', v)}
              onBlur={commit}
            />
          )}
          {/* Where it went is the other column, so a note has its own box. */}
          {noteInSpec(thing) ? (
            <Field
              label="Note"
              value={draft?.spec.note ?? ''}
              multiline
              onChange={(v) => editSpec('note', v)}
              onBlur={commit}
            />
          ) : null}

          {/* The rarely used fields, named but not given a box each. A tap
              opens the box where it would have sat. */}
          {pills}
        </View>

        {/* The hex, as a line of small text under the photos: the least exact
            thing on a paint's record, so the quietest. A tap opens it as a box,
            and leaving the box writes it like any other. */}
        {isPaint ? (
          hexEditing ? (
            <TextInput
              style={styles.hexInput}
              value={draft?.spec.hex ?? ''}
              onChangeText={(v) => editSpec('hex', v)}
              onBlur={() => { setHexEditing(false); commit(); }}
              autoFocus
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={9}
              returnKeyType="done"
              accessibilityLabel="Swatch (hex)"
            />
          ) : (
            <Pressable
              onPress={() => setHexEditing(true)}
              style={styles.hexLine}
              accessibilityRole="button"
              accessibilityLabel={hexTyped ? 'Change the swatch' : 'Add a swatch'}
            >
              {swatch ? (
                <Text style={styles.hexText}>{swatch}</Text>
              ) : hexTyped ? (
                <>
                  <Text style={styles.hexText}>{hexTyped}</Text>
                  <Text style={styles.hexAdd}>Six hex digits draw a swatch</Text>
                </>
              ) : (
                <>
                  <Icon name="add" size={14} color={Colors.textMuted} />
                  <Text style={styles.hexAdd}>Swatch</Text>
                </>
              )}
            </Pressable>
          )
        ) : null}

        {/* The answer, with *Change* for the once in its life somebody moves
            the dryer. Every room as a chip was a paragraph standing in for one
            word. */}
        {thing.spec.vehicle ? null : (
          <Section title={areaWord(kindOfPlace) === 'room' ? 'Room' : 'Area'}>
            {roomOpen ? (
              <View style={styles.chips}>
                {locations.map((location) => {
                  const on = thing.room === location.name;
                  return (
                    <Chip
                      key={location.id}
                      label={location.name}
                      on={on}
                      onPress={() => {
                        patch({ room: on ? null : location.name }, on ? `Moved to ${wholePlace(kindOfPlace).toLowerCase()}` : `Moved to ${location.name}`);
                        setRoomOpen(false);
                      }}
                    />
                  );
                })}
              </View>
            ) : (
              <View style={styles.line}>
                <Text style={[styles.none, styles.grow]}>{thing.room ?? wholePlace(kindOfPlace)}</Text>
                <LinkButton label="Change" onPress={() => setRoomOpen(true)} accessibilityLabel="Change the room" />
              </View>
            )}
          </Section>
        )}

        {/* ── what it takes ──────────────────────────────────────────── */}
        {KINDS_WITH_CONSUMABLES.includes(thing.kind) || thing.consumables.length > 0 ? (
          <Section title="Parts to rebuy">
            {thing.consumables.map((item, index) => (
              <View key={`${item}-${index}`} style={styles.line}>
                <Text style={[styles.none, styles.grow]} selectable>{item}</Text>
                <LinkButton
                  label="Remove"
                  colour={Colors.danger}
                  accessibilityLabel={`Remove ${item}`}
                  onPress={() => patch({ consumables: thing.consumables.filter((_, i) => i !== index) }, 'Removed')}
                />
              </View>
            ))}
            <LinkButton label="Add a part" onPress={() => setPartSheet(true)} accessibilityLabel="Add a part to rebuy" />
          </Section>
        ) : null}

        {/* How often, who does it and when, behind one word. */}
        {KINDS_WITH_SERVICING.includes(thing.kind) ? (
          <Section title="Service">
            {/* Read off the job on the list when there is one, so this line
                and the list cannot say two different things. */}
            {serviceJob?.repeatDays || thing.serviceDays ? (
              <Text style={styles.none}>
                Every {describeCycle((serviceJob?.repeatDays ?? thing.serviceDays)!)}
                {thing.spec.servicedBy ? `, ${thing.spec.servicedBy}` : ''}
                {serviceJob
                  ? serviceJob.dueAt
                    ? `, next due ${formatDayFirst(dayKey(serviceJob.dueAt))}`
                    : ''
                  : ', no date set'}
              </Text>
            ) : null}
            <LinkButton
              label={serviceJob || thing.serviceDays ? 'Change the service dates' : 'Add a service date'}
              accessibilityLabel="Service dates"
              onPress={() => openService()}
            />
          </Section>
        ) : null}

        <View style={styles.remove}>
          <LinkButton label="Remove this item" colour={Colors.danger} onPress={() => setConfirmDelete(true)} />
        </View>
      </ScrollView>
      </View>

      <Sheet visible={adding} title={`Add to ${thingHeadline(thing).toLowerCase()}`} onClose={() => setAdding(false)}>
        <View>
          <RecordRow picture={iconPicture('camera')} title="Take a photo" onPress={() => add(() => attachPhotos('camera'))} />
          <RecordRow picture={iconPicture('photos')} title="Choose photos" onPress={() => add(() => attachPhotos('library'))} />
          <RecordRow
            picture={iconPicture('document')}
            title="Add a document"
            detail="Such as a receipt or a warranty"
            onPress={() => add(() => openDocumentSheet(null))}
          />
          <RecordRow
            picture={iconPicture('pencil')}
            title={noteOf(thing) ? 'Edit note' : 'Add a note'}
            detail={noteOf(thing) ? null : 'Search finds the words in it'}
            onPress={() => add(() => setNoteSheet(true))}
          />
          <RecordRow
            picture={iconPicture('wrench')}
            title="Add work done"
            detail="Such as a service or repair"
            onPress={() => add(() => setWorkSheet('work'))}
          />
          {KINDS_WITH_SERVICING.includes(thing.kind) ? (
            <RecordRow
              picture={iconPicture('calendar')}
              title={serviceJob || thing.serviceDays ? 'Change the service dates' : 'Add a service date'}
              onPress={() => add(() => openService())}
            />
          ) : null}
          {KINDS_WITH_CONSUMABLES.includes(thing.kind) ? (
            <RecordRow
              picture={iconPicture('basket')}
              title="Add a part to rebuy"
              detail="Such as a filter or a bulb"
              onPress={() => add(() => setPartSheet(true))}
            />
          ) : null}
        </View>
      </Sheet>
      <Sheet
        visible={partSheet}
        title="Add a part to rebuy"
        onClose={() => setPartSheet(false)}
        footer={(
          <SolidButton
            label="Save"
            full
            disabled={busy || !consumableDraft.trim()}
            onPress={() => {
              setPartSheet(false);
              void addConsumable();
            }}
          />
        )}
      >
        <FieldBox
          label="Its name and number"
          value={consumableDraft}
          onChange={setConsumableDraft}
          maxLength={60}
          autoFocus
        />
      </Sheet>
      <NoteSheet
        visible={noteSheet}
        thing={thing}
        onClose={() => setNoteSheet(false)}
        onSaved={(next, words) => {
          setThing(next);
          // The same note has a box in Edit details, which would write the old one back.
          setDraft((d) => (d ? {
            ...d, notes: next.notes ?? '', spec: { ...d.spec, note: next.spec.note ?? '' },
          } : d));
          setNoteSheet(false);
          showToast(words);
        }}
      />
      <WorkDoneSheet
        visible={workSheet === 'work'}
        job={null}
        by={null}
        onClose={() => setWorkSheet(null)}
        onSave={async (done) => {
          await keepWork(thing.propertyId, [thing.id], done);
          setWorkSheet(null);
          showToast('Saved');
          void refreshDocuments();
        }}
      />
      <MarkDoneSheet
        job={workSheet === 'service' ? serviceJob : null}
        by={thing.spec.servicedBy ?? null}
        about={[thing.id]}
        onClose={() => setWorkSheet(null)}
        onDone={(job) => {
          setWorkSheet(null);
          setServiceJob(job);
          void refreshDocuments();
        }}
      />

      <AddDocumentSheet
        visible={documentSheet !== null}
        householdId={thing.householdId}
        propertyId={thing.propertyId}
        things={placeThings.length > 0 ? subjectsOf(placeThings) : [thing]}
        locations={locations}
        about={thing}
        file={documentSheet?.path ? { path: documentSheet.path, thing } : null}
        onClose={() => setDocumentSheet(null)}
        onAdded={() => {
          const moved = documentSheet?.path;
          setDocumentSheet(null);
          const now = thingRef.current;
          if (moved && now) setThing({ ...now, documentPaths: now.documentPaths.filter((p) => p !== moved) });
          showToast('Saved');
          void refreshDocuments();
        }}
      />

      <PhotoViewer
        visible={viewing !== null}
        photos={thing.photoPaths.map((path) => photoUrls[path]).filter(Boolean)}
        startIndex={viewing ?? 0}
        onClose={() => setViewing(null)}
        onRemove={(index) => {
          const path = thing.photoPaths.filter((one) => photoUrls[one])[index];
          setViewing(null);
          if (path) removePhoto(path);
        }}
      />

      {/* Together, because a cycle with nobody to call is half an answer and one
          with no first date never surfaces at all. */}
      <Sheet
        visible={!!service}
        title="Service dates"
        subtitle={thingHeadline(thing)}
        onClose={() => setService(null)}
        footer={<PrimaryButton label="Save" busy={busy} onPress={scheduleService} />}
      >
        <View style={styles.field}>
          <Text style={styles.fieldLabel}>How often</Text>
          <View style={styles.chips}>
            {(service && !SERVICE_CYCLES.includes(service.days)
              ? [...SERVICE_CYCLES, service.days].sort((a, b) => a - b) : SERVICE_CYCLES).map((days) => (
                <Chip
                  key={days}
                  label={`Every ${describeCycle(days)}`}
                  on={service?.days === days}
                  onPress={() => setService((d) => (
                    d ? { ...d, days, first: formatLooseDate(isoDate(addDays(new Date(), days))) } : d
                  ))}
                />
            ))}
          </View>
        </View>
        <DateField
          label="Next due"
          value={service?.first ?? ''}
          onChangeValue={(v) => setService((d) => (d ? { ...d, first: v } : d))}
        />
        <FieldBox
          label="Who services it"
          optional
          value={service?.by ?? ''}
          onChange={(v) => setService((d) => (d ? { ...d, by: v } : d))}
          maxLength={120}
        />
        <Text style={styles.hint}>
          A line appears on the first page when it is due. Nothing is sent to your phone.
        </Text>
        {thing.serviceDays || serviceJob ? (
          <LinkButton label="Remove the service dates" colour={Colors.danger} onPress={stopService} />
        ) : null}
      </Sheet>

      {/* The shared capture bar, in a sheet, filing into Snag. */}
      {report ? (
        <Sheet
          visible={reporting}
          title="Report a problem"
          subtitle={thingHeadline(thing)}
          onClose={() => setReporting(false)}
        >
          <ComposeBar
            pathPrefix={thing.householdId}
            onAdd={fileReport}
            words={{ placeholder: 'What is wrong?', sendLabel: 'Add to Snag' }}
            embedded
          />
          <Text style={styles.hint}>It goes on your list in Snag.</Text>
        </Sheet>
      ) : null}

      {isPaint ? (
        <PaintAreaSheet
          visible={!!areaSheet}
          editing={editingArea}
          areas={areas}
          onChoose={(area) => {
            if (editingArea !== null && areaSheet?.index != null) {
              const index = areaSheet.index;
              writeAreas(areas.map((a, i) => (i === index ? area : a)), 'Saved');
            } else {
              writeAreas([...areas, area], `${area} added`);
            }
          }}
          onRemove={() => {
            if (editingArea === null || areaSheet?.index == null) return;
            const index = areaSheet.index;
            writeAreas(areas.filter((_, i) => i !== index), `${editingArea} removed`);
          }}
          onClose={() => setAreaSheet(null)}
        />
      ) : null}

      <ConfirmDialog
        visible={confirmDelete}
        title="Remove this?"
        message="Any job about it stays, in Upkeep and in Snag. It just stops pointing at this."
        confirmLabel="Remove"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </View>
  );
}

/**
 * One field: its name above, a box below, the full width of the card.
 *
 * It used to be a label on the left and a right-aligned value on the right,
 * which had two problems. The small one is that it overflowed: `flex: 1` on a
 * react-native-web `TextInput` is an `<input>` with an intrinsic width of about
 * twenty characters, and `min-width: auto` refuses to shrink below it, so the
 * row grew past the card and a right-aligned value spilled off the screen edge.
 * `minWidth: 0` stops that.
 *
 * The large one is that a two-column row has nowhere to put a long answer.
 * "Award Appliances" and `MSZ-AP50VGK` are exactly what somebody came to this
 * screen to read, and truncating them to fit a 200px box defeats the screen.
 * Stacked, nothing truncates and a blank box reads as a blank box — which is
 * what this page needed anyway once every field started showing.
 */
function Field({
  label, value, mono, multiline, onChange, onBlur, onCopy, savedValue, autoFocus,
}: {
  label: string;
  value: string;
  mono?: boolean;
  multiline?: boolean;
  onChange: (value: string) => void;
  /** Leaving the box is what writes it. */
  onBlur?: () => void;
  /** The stored value, for the copy button — never the half-typed draft. */
  savedValue?: string | null;
  onCopy?: (label: string, value: string) => void;
  /** Take the cursor as it appears: a box somebody has just opened from its pill. */
  autoFocus?: boolean;
}) {
  const copies = !!onCopy && !!savedValue;
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {/* No placeholder. Grey example text in a box on this page reads as a
          value somebody already entered. The label above says what it wants. */}
      <View>
        <TextInput
          style={[styles.input, mono && styles.inputMono, multiline && styles.inputMulti, copies && styles.inputCopies]}
          value={value}
          onChangeText={onChange}
          onBlur={onBlur}
          autoCorrect={!mono}
          autoCapitalize={mono ? 'characters' : 'sentences'}
          multiline={multiline}
          maxLength={multiline ? 1000 : 80}
          returnKeyType="done"
          autoFocus={autoFocus}
          accessibilityLabel={label}
        />
        {/* Inside the box it copies, and as big as anything else pressed here. */}
        {copies ? (
          <Pressable
            onPress={() => onCopy!(label, savedValue!)}
            style={styles.copy}
            accessibilityRole="button"
            accessibilityLabel={`Copy ${label}`}
          >
            <Icon name="copy-outline" size={20} color={Colors.textPrimary} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: Colors.background },
  hidden: { display: 'none' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.background },
  grow: { flex: 1, minWidth: 0 },
  line: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, minHeight: MIN_TOUCH_TARGET },
  none: { fontSize: 16, lineHeight: 22, color: Colors.textPrimary },
  hint: { fontSize: Typography.subhead, lineHeight: 20, color: Colors.textMuted },
  // An item with nothing on its label recorded, asked for where its model would be.
  missing: { borderRadius: Radius.card, padding: 16, marginTop: 14, gap: 6, backgroundColor: Colors.primaryLight },
  missingTitle: { fontSize: 19, lineHeight: 25, fontWeight: Typography.bold, color: Colors.textPrimary },
  missingButtons: { gap: 10, marginTop: 8 },
  reading: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, minHeight: MIN_TOUCH_TARGET },
  fromRow: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.primaryLight,
    borderRadius: Radius.button, paddingLeft: Spacing.md, marginTop: 14,
  },
  from: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: MIN_TOUCH_TARGET },
  fromTitles: { flex: 1, minWidth: 0 },
  fromKey: { fontSize: 14, color: Colors.primary },
  fromName: { fontSize: 16, fontWeight: Typography.semibold, color: Colors.textPrimary },
  fromClear: { width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  photoStrip: { marginBottom: Spacing.sm },
  photoWrap: { marginRight: Spacing.sm },
  photo: { width: 220, height: 165, borderRadius: Radius.card, backgroundColor: Colors.border },
  docRemove: { width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  // ── Edit details ──
  content: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 40 },
  rows: { gap: Spacing.lg },
  field: { gap: 6, minWidth: 0 },
  fieldLabel: { fontSize: 14, lineHeight: 19, fontWeight: Typography.semibold, color: Colors.textPrimary },
  input: {
    // Without minWidth an <input> keeps its intrinsic twenty-character width on
    // web and pushes the row past the card.
    minWidth: 0, width: '100%', minHeight: 52, paddingHorizontal: 13, paddingVertical: Spacing.sm,
    fontSize: Typography.body, color: Colors.textPrimary, backgroundColor: Colors.sunken, borderRadius: Radius.input,
  },
  inputMono: { fontFamily: Fonts.mono },
  inputMulti: { minHeight: 104, textAlignVertical: 'top', paddingTop: 13 },
  inputCopies: { paddingRight: MIN_TOUCH_TARGET + 6 },
  copy: {
    position: 'absolute', right: 2, top: 2, width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET,
    alignItems: 'center', justifyContent: 'center',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  // What nearly every record leaves empty: named, and a box once it is wanted.
  offerTap: {
    flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: MIN_TOUCH_TARGET, paddingHorizontal: 14,
    borderRadius: Radius.pill, borderWidth: 1, borderStyle: 'dashed', borderColor: FIELD_LINE ?? Colors.border,
  },
  offerLabel: { fontSize: 15, fontWeight: Typography.semibold, color: Colors.primary },
  hexLine: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, alignSelf: 'flex-start', minHeight: MIN_TOUCH_TARGET, marginTop: Spacing.sm },
  hexText: { fontFamily: Fonts.mono, fontSize: 14, color: Colors.textMuted },
  hexAdd: { fontSize: 14, color: Colors.textMuted },
  hexInput: {
    alignSelf: 'flex-start', width: 170, minWidth: 0, minHeight: MIN_TOUCH_TARGET, marginTop: Spacing.sm,
    paddingHorizontal: 13, borderRadius: Radius.input, backgroundColor: Colors.sunken,
    fontFamily: Fonts.mono, fontSize: Typography.body, color: Colors.textPrimary,
  },
  doneTap: { minHeight: MIN_TOUCH_TARGET, justifyContent: 'center', alignSelf: 'flex-end', paddingHorizontal: Spacing.sm },
  doneLabel: { fontSize: 16, fontWeight: Typography.semibold, color: Colors.primary },
  remove: { borderTopWidth: 1, borderTopColor: Colors.hairline, marginTop: 20, paddingTop: 12 },
});
