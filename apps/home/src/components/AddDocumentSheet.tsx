import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';

import {
  dayKey, documentFileName, documentName, formatDayFirst, matchDocument, parseLooseDate, type DocumentMatch, type NewDocument,
} from '@snag/supabase-queries';
import { Group, Pill, PrimaryButton, Row } from '@snag/app-core/components/Grouped';
import Icon from '@snag/app-core/components/Icon';
import Sheet from '@snag/app-core/components/Sheet';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Spacing, Typography } from '@snag/app-core/constants/theme';
import { failureReason } from '@snag/app-core/lib/deadline';
import {
  compressAndUpload, PHOTO_PICK_LIMIT, photoFileName, pickPhotos, takePhoto,
} from '@snag/app-core/lib/photoUpload';
import { renovations } from '@snag/integrations';
import { showAlert } from '@snag/app-core/lib/alert';
import { createDocument, deleteStoredFiles, getSnags, readDocument, uploadFile } from '@snag/app-core/lib/supabase';

import {
  applyReading, detailsFrom, EMPTY_DRAFT, FOR_NOTHING, type DocumentDraft, type DocumentFor,
} from '../lib/documentForm';
import { setVehicleDate } from '../lib/dates';
import { labelReadingEnabled } from '../lib/labelReading';
import { ownerOf } from '../lib/record';
import { dateSetBy, datesOf, hasOwnPlace, isVehicle } from '../lib/vehicles';
import type { Location, Snag, Thing } from '../types';
import { DocumentFields, DocumentForField } from './DocumentFields';
import { iconPicture, RecordRow } from './RecordParts';
import RenovationField, { NO_RENOVATION, type RenovationAnswer } from './RenovationField';

/** `read-document` takes ten. */
const MAX_PAGES = 10;
/** The bucket's own limit. */
const MAX_FILE_MB = 15;

interface Props {
  visible: boolean;
  householdId: string;
  propertyId: string;
  things: Thing[];
  locations: Location[];
  /** Added from an item's page: that item is already chosen. */
  about?: Thing | null;
  /** Added from a room's page: that room is already chosen, and an item may join it. */
  room?: Location | null;
  /** Added from a renovation's page: that renovation is already chosen. */
  renovation?: { id: string; name: string } | null;
  /** A file already attached to an item, being given its details. It moves into the document. */
  file?: { path: string; thing: Thing } | null;
  /** Offers the papers already in somebody's email, where the page can open that. */
  onEmail?: () => void;
  onClose: () => void;
  onAdded: (documentId: string) => void;
}

const MATCH_WORDS: Record<DocumentMatch['by'], string> = {
  serial: 'Matched by serial number.',
  model: 'Matched by model number.',
  name: 'Matched by name.',
};

const stem = (path: string) => documentName(path).replace(/\.[a-z0-9]{2,4}$/i, '');

/**
 * Adding a document: the paper first, then its details.
 *
 * Pages are stored as they are taken and read together, so a two-page policy is
 * one document. The reading lands in boxes somebody checks: it never fills one
 * already typed in, and nothing is saved until *Save*. Save never waits for it.
 *
 * Leaving without saving removes the stored pages, because nothing else would
 * ever point at them. A file that was already on an item stays there.
 */
export default function AddDocumentSheet({
  visible, householdId, propertyId, things, locations, about = null, room = null, renovation = null, file = null, onEmail, onClose, onAdded,
}: Props) {
  const [step, setStep] = useState<'choose' | 'pages' | 'details'>('choose');
  const [photos, setPhotos] = useState<string[]>([]);
  const [files, setFiles] = useState<string[]>([]);
  const [draft, setDraft] = useState<DocumentDraft>(EMPTY_DRAFT);
  const [target, setTarget] = useState<DocumentFor>(FOR_NOTHING);
  const [reno, setReno] = useState<RenovationAnswer>(NO_RENOVATION);
  const [matched, setMatched] = useState<DocumentMatch['by'] | null>(null);
  const [reading, setReading] = useState<'no' | 'reading' | 'read' | 'failed'>('no');
  const [readWords, setReadWords] = useState('');
  const [busy, setBusy] = useState<'' | 'uploading' | 'saving'>('');
  const [problem, setProblem] = useState<string | null>(null);
  /** The home's dates, for a paper that sets one of a vehicle's. Null when they could not be read. */
  const [jobs, setJobs] = useState<Snag[] | null>(null);

  // One opening at a time: an upload or a reading from the last one is not this one's.
  const run = useRef(0);
  // Somebody has said what it is for, so a match must not change it.
  const answered = useRef(false);
  // Save has been pressed. Even a failed one may have landed, so from here the
  // pages are kept: a stray file is better than a document without its pages.
  const keep = useRef(false);
  const stored = useRef<string[]>([]);

  useEffect(() => {
    if (!visible) return undefined;
    run.current += 1;
    keep.current = false;
    stored.current = [];
    const item = file?.thing ?? about;
    answered.current = !!item;
    setStep(file ? 'details' : 'choose');
    setPhotos([]);
    setFiles(file ? [file.path] : []);
    setDraft(EMPTY_DRAFT);
    setTarget({
      wholeHouse: false, thingIds: item ? [item.id] : [], locationIds: room ? [room.id] : [],
    });
    setReno({ projectId: renovation?.id ?? null, paid: false });
    setMatched(null);
    setReading('no');
    setBusy('');
    setProblem(null);
    if (file) void read([file.path], stem(file.path));
    setJobs(null);
    if (things.some(isVehicle)) {
      const mine = run.current;
      getSnags({ propertyId, kind: 'upkeep', status: ['open', 'doing'] })
        .then((rows) => { if (mine === run.current) setJobs(rows); }, () => {});
    }
    return () => {
      run.current += 1;
      if (!keep.current && stored.current.length > 0) void deleteStoredFiles(stored.current);
    };
    // Set up once per opening; the props are what it opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  /** Reads the pages into the empty boxes. `fallback` names it when there is no reading. */
  async function read(paths: string[], fallback = '') {
    const mine = run.current;
    const named = (now: DocumentDraft) => (now.name ? now : { ...now, name: fallback });
    if (!labelReadingEnabled()) {
      setDraft(named);
      return;
    }
    setReading('reading');
    try {
      const said = await readDocument(paths);
      if (mine !== run.current) return;
      if (!said) throw new Error("This document couldn't be made out. Enter the details yourself.");
      setDraft((now) => named(applyReading(now, said)));
      if (!answered.current) {
        const match = matchDocument(said, things);
        if (match) {
          setTarget((now) => ({ ...now, wholeHouse: false, thingIds: match.things.map((t) => t.id) }));
          setMatched(match.by);
        } else if (said.wholeHouse && !room && !renovation) {
          setTarget({ ...FOR_NOTHING, wholeHouse: true });
        }
      }
      setReading('read');
    } catch (err) {
      if (mine !== run.current) return;
      setDraft(named);
      setReadWords(err instanceof Error ? err.message : "This document couldn't be read.");
      setReading('failed');
    }
  }

  async function store(uris: string[], dropped = 0) {
    if (uris.length === 0) return;
    const mine = run.current;
    setBusy('uploading');
    setProblem(null);
    const landed: string[] = [];
    let failed: unknown = null;
    for (const uri of uris) {
      try {
        const { path, error } = await compressAndUpload(uri, photoFileName(householdId));
        if (error || !path) throw error ?? new Error('The page did not upload');
        landed.push(path);
      } catch (err) {
        failed = err;
      }
    }
    // The sheet was closed while this was going up.
    if (mine !== run.current) {
      if (landed.length > 0) void deleteStoredFiles(landed);
      return;
    }
    stored.current.push(...landed);
    setBusy('');
    setPhotos((now) => [...now, ...landed]);
    if (landed.length > 0) setStep('pages');
    const missed = uris.length - landed.length;
    if (missed > 0) {
      setProblem(`${missed === 1 ? "A page didn't save" : `${missed} pages didn't save`}: ${failureReason(failed)}`);
    } else if (dropped > 0) {
      setProblem(`${PHOTO_PICK_LIMIT} photos at a time. Add the other ${dropped} next.`);
    }
  }

  async function camera() {
    const uri = await takePhoto();
    if (uri) await store([uri]);
  }

  async function library() {
    const { uris, dropped } = await pickPhotos();
    const room = MAX_PAGES - photos.length;
    await store(uris.slice(0, room), dropped + Math.max(0, uris.length - room));
  }

  async function pdf() {
    const result = await DocumentPicker.getDocumentAsync({
      type: 'application/pdf', copyToCacheDirectory: true, multiple: false,
    });
    const asset = result.canceled ? null : result.assets?.[0];
    if (!asset) return;
    if (asset.size && asset.size > MAX_FILE_MB * 1024 * 1024) {
      setProblem(`That file is over ${MAX_FILE_MB} MB, which is the most Snag Home can keep.`);
      return;
    }
    const mine = run.current;
    setBusy('uploading');
    setProblem(null);
    try {
      const { path, error } = await uploadFile(
        asset.uri, documentFileName(householdId, asset.name ?? 'document.pdf'), 'application/pdf',
      );
      if (error || !path) throw error ?? new Error('The file did not upload');
      if (mine !== run.current) {
        void deleteStoredFiles([path]);
        return;
      }
      stored.current.push(path);
      setFiles([path]);
      setStep('details');
      void read([path], stem(path));
    } catch (err) {
      if (mine === run.current) setProblem(`That file didn't save: ${failureReason(err)}`);
    } finally {
      if (mine === run.current) setBusy('');
    }
  }

  function removePage(path: string) {
    const left = photos.filter((one) => one !== path);
    stored.current = stored.current.filter((one) => one !== path);
    void deleteStoredFiles([path]);
    setPhotos(left);
    if (left.length === 0) setStep('choose');
  }

  // A new warrant moves the warrant's date. It is said before *Save*, and only
  // for one vehicle: a paper for two says nothing certain about either.
  const chosen = things.filter((t) => target.thingIds.includes(t.id));
  const its = chosen.map((t) => (isVehicle(t) ? t : ownerOf(t, things)));
  const vehicle = its[0] && its.every((one) => one?.id === its[0]!.id) ? its[0] : null;
  const endsOn = parseLooseDate(draft.endsOn) ?? null;
  const date = vehicle && jobs && !target.wholeHouse
    ? dateSetBy({ kind: draft.kind, name: draft.name, endsOn }, datesOf(vehicle, things, jobs), dayKey(new Date()))
    : null;

  async function save() {
    const result = detailsFrom(draft, things.filter((t) => target.thingIds.includes(t.id)));
    if ('problem' in result) {
      setProblem(result.problem);
      return;
    }
    setBusy('saving');
    setProblem(null);
    const input: NewDocument = {
      ...result.details, propertyId, photoPaths: photos, documentPaths: files, ...target,
      fromThingId: file?.thing.id ?? null,
    };
    try {
      keep.current = true;
      const id = await createDocument(input);
      if (date && vehicle && endsOn) {
        // The document is saved whatever happens here, so a refusal is said and never thrown.
        await setVehicleDate(vehicle, date, endsOn, date.job?.repeatDays ?? date.days).catch(() => {
          showAlert('Partly saved', `The document is saved. The ${date.name.toLowerCase()} date is not: set it on the ${vehicle.name} page.`);
        });
      }
      if (reno.projectId) {
        await renovations.setDocument(id, reno.projectId, reno.paid).catch(() => {
          showAlert('Partly saved', 'The document is saved. It is not on the renovation: open it to add it there.');
        });
      }
      onAdded(id);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Couldn't save that. Try again.");
    } finally {
      setBusy('');
    }
  }

  const uploading = busy === 'uploading';
  const footer = step === 'pages' ? (
    <PrimaryButton
      label="Next"
      disabled={uploading}
      onPress={() => {
        setProblem(null);
        setStep('details');
        void read(photos);
      }}
    />
  ) : step === 'details' ? (
    <PrimaryButton label="Save" busy={busy === 'saving'} onPress={save} />
  ) : undefined;

  return (
    <Sheet
      visible={visible}
      title={step === 'details' ? 'Check the details' : 'Add a document'}
      onClose={onClose}
      footer={footer}
    >
      {problem ? <Text style={styles.problem} accessibilityRole="alert">{problem}</Text> : null}
      {uploading ? (
        <View style={styles.line}>
          <ActivityIndicator color={Colors.primary} />
          <Text style={styles.hint}>Uploading</Text>
        </View>
      ) : null}

      {step === 'choose' && !uploading ? (
        <View>
          <RecordRow
            picture={iconPicture('camera')}
            title="Take a photo"
            detail="One photo for each page"
            onPress={camera}
          />
          <RecordRow picture={iconPicture('photos')} title="Choose photos" onPress={library} />
          <RecordRow
            picture={iconPicture('document')}
            title="Choose a file"
            detail="Such as a PDF receipt or manual"
            onPress={pdf}
          />
          {onEmail ? (
            <RecordRow
              picture={iconPicture('mail')}
              title="From your email"
              detail="Find old ones, or forward new ones"
              onPress={onEmail}
            />
          ) : null}
        </View>
      ) : null}

      {step === 'pages' ? (
        <>
          <Group>
            {photos.map((path, index) => (
              <Row
                key={path}
                title={`Page ${index + 1}`}
                leading={<Icon name="document" size="md" color={Colors.textSecondary} />}
                accessory={(
                  <Pill label="Remove" accessibilityLabel={`Remove page ${index + 1}`} onPress={() => removePage(path)} />
                )}
              />
            ))}
          </Group>
          {photos.length < MAX_PAGES && !uploading ? (
            <Group>
              <Row
                title={`Take a photo of page ${photos.length + 1}`}
                onPress={camera}
                leading={<Icon name="camera" size="md" color={Colors.primary} />}
              />
              <Row
                title="Choose more photos"
                onPress={library}
                leading={<Icon name="photos" size="md" color={Colors.primary} />}
              />
            </Group>
          ) : null}
        </>
      ) : null}

      {step === 'details' ? (
        <>
          {reading === 'reading' ? (
            <View style={styles.line}>
              <ActivityIndicator color={Colors.primary} />
              <Text style={styles.hint}>Reading the document</Text>
            </View>
          ) : reading === 'read' ? (
            <Text style={styles.hint}>These details were read from the document. Check them before you save.</Text>
          ) : reading === 'failed' ? (
            <Text style={styles.hint}>{readWords}</Text>
          ) : null}
          <DocumentForField
            wholeHouseOffered={!things.some((t) => isVehicle(t) && hasOwnPlace(t))}
            value={target}
            onChange={(next) => {
              answered.current = true;
              setMatched(null);
              setTarget(next);
            }}
            things={things}
            locations={locations}
            note={matched ? MATCH_WORDS[matched] : null}
          />
          <DocumentFields draft={draft} onChange={setDraft} />
          <RenovationField
            propertyId={propertyId}
            value={reno}
            onChange={setReno}
            invoice={draft.kind === 'receipt'}
            cost={draft.amount}
          />
          {date && vehicle ? (
            <Text style={styles.hint}>
              {`Saving this also changes the ${date.name.toLowerCase()} date for ${vehicle.name} to ${formatDayFirst(endsOn)}.`}
            </Text>
          ) : null}
        </>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  hint: { flexShrink: 1, fontSize: Typography.subhead, lineHeight: 20, color: Colors.textMuted },
  problem: { fontSize: Typography.subhead, lineHeight: 20, color: Colors.danger },
});
