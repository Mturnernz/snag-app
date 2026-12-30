import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { dayKey, formatExactDate, formatMoney, thingHeadline } from '@snag/supabase-queries';
import ConfirmDialog from '@snag/app-core/components/ConfirmDialog';
import Icon from '@snag/app-core/components/Icon';
import PhotoViewer from '@snag/app-core/components/PhotoViewer';
import Sheet from '@snag/app-core/components/Sheet';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Fonts, MIN_TOUCH_TARGET, Typography } from '@snag/app-core/constants/theme';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { useToast } from '@snag/app-core/hooks/useToast';
import { addPhotos, type PhotoSource } from '@snag/app-core/lib/addPhotos';
import { showAlert } from '@snag/app-core/lib/alert';
import { copyToClipboard } from '@snag/app-core/lib/clipboard';
import { createDocument, deleteStoredFiles, updateThing } from '@snag/app-core/lib/supabase';

import { clearVehicleDate, deleteVehicle, finishJob, setVehicleDate } from '../lib/dates';
import { dayWords, isWorkDone, itemLine, itemPicture, papersNotUnder } from '../lib/record';
import { dueNow } from '../lib/upkeep';
import {
  datesOf, hasOwnPlace, partsOf, spent, typeOf, vehicleDocuments, vehicleFacts, vehicleHistory, vehicleLine, VEHICLES,
  type VehicleDate,
} from '../lib/vehicles';
import type { HouseDocument, RootStackParamList, Snag, Thing } from '../types';
import { DocumentRecordRow, ItemPapers } from './DocumentRow';
import FactSheet from './FactSheet';
import HistoryStrip from './HistoryStrip';
import PictureView from './PictureView';
import { GUTTER, iconPicture, LinkButton, PAPERS_UNDER_ROW, RecordRow, Section, SolidButton } from './RecordParts';
import { PartSheet, VehicleDateSheet, VehicleForm } from './VehicleSheets';
import WorkDoneSheet, { type WorkDone } from './WorkDoneSheet';

/** What the page's *Add* can open here; the document sheet is the page's own. */
export type VehicleSheet = 'work' | 'part' | 'photo' | 'edit' | 'menu' | 'remove' | 'view' | null;

const reason = (err: unknown) => (err instanceof Error ? err.message : 'Please try again.');

/** What ticking a date off is called: a service is done, anything else is renewed. */
const finishWords = (date: VehicleDate | null) => (date && /servic/i.test(date.name)
  ? { title: 'Mark as serviced', what: 'Serviced', next: 'Next service' }
  : { title: 'Mark as renewed', what: `${date?.name ?? 'It'} renewed`, next: date?.name === 'Insurance' ? 'Renews' : 'Next due' });

/**
 * A boat, car or caravan, all on one page: its number, its dates, what has been
 * done and what that cost, its parts, its documents and its facts.
 */
export default function VehicleView({
  vehicle, home, things, documents, jobs, urls, names, open, setOpen, onChanged, onDeleted, onAddDocument, onAllDocuments,
}: {
  vehicle: Thing;
  home: { id: string; householdId: string; name: string };
  /** Everything at its home. */
  things: Thing[];
  documents: HouseDocument[];
  /** Every open date at its home. */
  jobs: Snag[];
  urls: Record<string, string>;
  /** Every record's name, so two are never called the same. */
  names: string[];
  open: VehicleSheet;
  setOpen: (next: VehicleSheet) => void;
  onChanged: () => Promise<void>;
  onDeleted: () => void;
  onAddDocument: () => void;
  onAllDocuments: () => void;
}) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { showToast } = useToast();
  const { members, profile, refresh, reloadAccount } = useHousehold();
  const own = hasOwnPlace(vehicle);
  // Its people, once they are read: nobody is said to be on it before then.
  const others = members.filter((one) => one.profileId !== profile.id).map((one) => one.displayName);
  const openPeople = () => navigation.navigate('Household', { householdId: home.householdId });
  const [date, setDate] = useState<VehicleDate | null>(null);
  /** The date is being ticked off rather than changed. */
  const [finishing, setFinishing] = useState(false);
  const [fact, setFact] = useState<Thing | 'new' | null>(null);

  const dates = useMemo(() => datesOf(vehicle, things, jobs), [vehicle, things, jobs]);
  const parts = useMemo(() => partsOf(vehicle, things), [vehicle, things]);
  const facts = useMemo(() => vehicleFacts(vehicle, things), [vehicle, things]);
  const papers = useMemo(
    () => vehicleDocuments(vehicle, things, documents).filter((d) => !isWorkDone(d)),
    [vehicle, things, documents],
  );
  /** One about a part is under that part. */
  const rest = papersNotUnder(parts, papers);
  const history = useMemo(() => vehicleHistory(vehicle, things, documents), [vehicle, things, documents]);
  const total = spent(history);
  const picture = itemPicture(vehicle);
  const link = urls[picture.path ?? ''];
  const kind = VEHICLES[typeOf(vehicle)];
  const words = finishWords(date);
  const line = vehicleLine(vehicle);

  const saved = async (said = 'Saved') => {
    setOpen(null);
    setDate(null);
    setFact(null);
    showToast(said);
    await onChanged();
  };

  function openDate(one: VehicleDate) {
    setFinishing(!!one.job && dueNow(one.job));
    setDate(one);
  }

  /** Work done, or a date ticked off with the work it was for. */
  async function saveWork(done: WorkDone) {
    let trouble: string | null = null;
    const job = date?.job ?? null;
    if (job) {
      const { unset } = await finishJob(job, done.next);
      if (unset) trouble = `It is marked as done. Its next date is not saved: press ${date!.name} to set it.`;
    }
    const note = {
      propertyId: vehicle.propertyId, kind: 'note' as const, name: done.what, fromName: done.by, dated: done.when,
      amount: done.amount, endsOn: null, notes: done.what, photoPaths: [], documentPaths: [], wholeHouse: false,
      thingIds: [vehicle.id],
    };
    try {
      await createDocument(note);
    } catch (err) {
      // With nothing ticked off yet, the sheet keeps what was typed.
      if (!job) throw err;
      trouble ??= 'The date is saved, but not the work done. Add it with Add work done.';
    }
    if (trouble) showAlert('Partly saved', trouble);
    await saved(done.next ? `Saved. Next due ${dayWords(`${done.next}T12:00:00`)}` : 'Saved');
  }

  /** A new photo takes the old one's place, and its file goes with it. */
  async function photo(source: PhotoSource) {
    setOpen(null);
    const old = vehicle.photoPaths;
    await addPhotos(home.householdId, async ([first, ...rest]) => {
      await updateThing(vehicle.id, { photoPaths: [first] });
      void deleteStoredFiles([...old, ...rest]);
    }, source);
    await onChanged();
  }

  async function removePhoto() {
    setOpen(null);
    try {
      const old = vehicle.photoPaths;
      await updateThing(vehicle.id, { photoPaths: [] });
      void deleteStoredFiles(old);
      await saved('Photo removed');
    } catch (err) {
      showAlert("Couldn't remove that", reason(err));
    }
  }

  async function remove() {
    setOpen(null);
    try {
      await deleteVehicle(vehicle, things, jobs);
      showToast('Deleted');
      onDeleted();
    } catch (err) {
      showAlert("Couldn't delete all of it", `${reason(err)} Press Delete again to finish.`);
      await onChanged();
    }
  }

  return (
    <View style={styles.page}>
      <Pressable
        onPress={() => setOpen(link ? 'view' : 'photo')}
        accessibilityRole="button"
        accessibilityLabel={link ? `Open the photo of ${vehicle.name}` : `Add a photo of ${vehicle.name}`}
      >
        <PictureView picture={picture} url={link} iconSize={48} style={styles.picture} />
      </Pressable>
      <View style={styles.head}>
        <View style={styles.grow}>
          <Text style={styles.title} accessibilityRole="header">{vehicle.name}</Text>
          {line || vehicle.spec.length ? (
            <Text style={styles.detail}>{[line, vehicle.spec.length].filter(Boolean).join(', ')}</Text>
          ) : null}
        </View>
        <Pressable
          onPress={() => setOpen('menu')}
          style={styles.edit}
          accessibilityRole="button"
          accessibilityLabel={`Edit ${vehicle.name}`}
        >
          <Icon name="edit" size={24} color={Colors.textPrimary} />
        </Pressable>
      </View>
      {vehicle.serial ? (
        <View style={styles.code}>
          <View style={styles.grow}>
            <Text style={styles.codeLabel}>{kind.idLabel}</Text>
            <Text style={styles.codeText} selectable>{vehicle.serial}</Text>
          </View>
          <SolidButton
            label="Copy"
            accessibilityLabel={`Copy ${kind.idLabel.toLowerCase()}`}
            onPress={async () => showToast((await copyToClipboard(vehicle.serial!)) ? 'Copied' : "Couldn't copy that")}
          />
        </View>
      ) : null}

      <Section title="Dates">
        {dates.map((one) => {
          const due = one.job?.dueAt ? formatExactDate(dayKey(one.job.dueAt)) : null;
          const late = !!one.job && dueNow(one.job);
          return (
            <Pressable
              key={one.job?.id ?? one.name}
              onPress={() => openDate(one)}
              style={styles.pair}
              accessibilityRole="button"
              accessibilityLabel={`${one.name}, ${due ? `${late ? 'due ' : ''}${due}` : 'no date'}`}
            >
              <Text style={styles.pairLabel}>{one.name}</Text>
              <Text style={[styles.pairValue, !due && styles.pairAdd, late && styles.pairLate]}>
                {due ? `${late ? 'Due ' : ''}${due}` : 'Add date'}
              </Text>
            </Pressable>
          );
        })}
      </Section>

      <Section title="Work done">
        {total !== null ? <Text style={styles.words}>{formatMoney(total)} recorded so far</Text> : null}
        <HistoryStrip
          history={history.slice(0, 8)}
          onDocument={(documentId) => navigation.navigate('DocumentDetail', { documentId })}
        />
        <LinkButton label="Add work done" onPress={() => setOpen('work')} />
      </Section>

      <Section title="Parts and gear">
        {parts.map((part) => (
          <View key={part.id}>
            <RecordRow
              picture={part.photoPaths[0] ? itemPicture(part) : iconPicture('wrench')}
              url={urls[part.photoPaths[0] ?? '']}
              title={thingHeadline(part)}
              detail={part.name ? itemLine(part) || null : null}
              onPress={() => navigation.navigate('ThingDetail', { thingId: part.id })}
            />
            <ItemPapers
              thing={part}
              documents={documents}
              onOpen={(document) => navigation.navigate('DocumentDetail', { documentId: document.id })}
              style={PAPERS_UNDER_ROW}
            />
          </View>
        ))}
        <LinkButton label="Add a part" onPress={() => setOpen('part')} />
      </Section>

      <Section title="Documents">
        {rest.slice(0, 3).map((document) => (
          <DocumentRecordRow
            key={document.id}
            document={document}
            hideFor
            onPress={() => navigation.navigate('DocumentDetail', { documentId: document.id })}
          />
        ))}
        {rest.length > 3
          ? <LinkButton label={`See all ${papers.length} documents`} onPress={onAllDocuments} />
          : <LinkButton label="Add a document" onPress={onAddDocument} />}
      </Section>

      <Section title="Facts">
        {facts.map((one) => (
          <Pressable
            key={one.id}
            onPress={() => setFact(one)}
            style={styles.pair}
            accessibilityRole="button"
            accessibilityLabel={`${one.name}, ${one.notes}. Edit`}
          >
            <Text style={styles.pairLabel}>{one.name}</Text>
            <Text style={styles.pairValue}>{one.notes}</Text>
          </Pressable>
        ))}
        {facts.length === 0 ? (
          <Text style={styles.words}>
            {typeOf(vehicle) === 'boat' ? 'Such as the engine hours, or when you bought it.' : 'Such as the odometer reading, or when you bought it.'}
          </Text>
        ) : null}
        <LinkButton label="Add a fact" onPress={() => setFact('new')} />
      </Section>

      {own ? (
        <Section title="People">
          {members.length > 0 ? (
            <Text style={styles.words}>
              {others.length > 0 ? `You and ${others.join(', ')}` : 'Only you can see it. Invite anybody else who uses it.'}
            </Text>
          ) : null}
          <LinkButton label={others.length > 0 ? 'See people' : 'Invite someone'} onPress={openPeople} />
        </Section>
      ) : null}

      <Sheet visible={open === 'menu'} title={vehicle.name ?? ''} onClose={() => setOpen(null)}>
        <View>
          <RecordRow title="Change the details" onPress={() => setOpen('edit')} />
          <RecordRow title={vehicle.photoPaths.length > 0 ? 'Change the photo' : 'Add a photo'} onPress={() => setOpen('photo')} />
          {vehicle.photoPaths.length > 0 ? <RecordRow title="Remove the photo" onPress={removePhoto} /> : null}
          {own ? (
            // Its place goes too, or is left to the others, which is that page's to do.
            <RecordRow
              title="Leave or delete"
              onPress={() => {
                setOpen(null);
                openPeople();
              }}
            />
          ) : <RecordRow title="Delete" onPress={() => setOpen('remove')} />}
        </View>
      </Sheet>
      <Sheet visible={open === 'photo'} title={`A photo of ${vehicle.name}`} onClose={() => setOpen(null)}>
        <View>
          <RecordRow picture={iconPicture('camera')} title="Take a photo" onPress={() => photo('camera')} />
          <RecordRow picture={iconPicture('photos')} title="Choose a photo" onPress={() => photo('library')} />
        </View>
      </Sheet>
      <VehicleForm
        visible={open === 'edit'}
        type={typeOf(vehicle)}
        vehicle={vehicle}
        taken={names}
        onClose={() => setOpen(null)}
        onSaved={(now) => {
          void saved();
          // Its place and household took the new name too.
          if (own && now.name !== vehicle.name) void refresh().then(reloadAccount);
        }}
      />
      <PartSheet visible={open === 'part'} vehicle={vehicle} onClose={() => setOpen(null)} onSaved={() => { void saved(); }} />
      <FactSheet
        visible={fact !== null}
        propertyId={vehicle.propertyId}
        vehicleId={vehicle.id}
        fact={fact === 'new' ? null : fact}
        onClose={() => setFact(null)}
        onSaved={(said) => { void saved(said); }}
      />
      <VehicleDateSheet
        date={finishing ? null : date}
        vehicle={vehicle}
        finishLabel={words.title}
        onFinish={() => setFinishing(true)}
        onClose={() => setDate(null)}
        onSave={async (day, days) => {
          await setVehicleDate(vehicle, date!, day, days);
          await saved();
        }}
        onClear={async () => {
          await clearVehicleDate(date!.job!);
          await saved('Removed');
        }}
      />
      <WorkDoneSheet
        visible={open === 'work' || (finishing && date !== null)}
        service={finishing && date ? date.job : null}
        by={null}
        words={words}
        onChangeDate={() => setFinishing(false)}
        onClose={() => {
          setOpen(null);
          setDate(null);
        }}
        onSave={saveWork}
      />
      <ConfirmDialog
        visible={open === 'remove'}
        title={`Delete ${vehicle.name}?`}
        message={`This deletes its details, dates, parts and facts for everyone in ${home.name}. Its documents are kept, under To sort. Type its name to delete it.`}
        confirmText={vehicle.name ?? undefined}
        confirmLabel="Delete"
        destructive
        onCancel={() => setOpen(null)}
        onConfirm={() => { void remove(); }}
      />
      <PhotoViewer visible={open === 'view'} photos={link ? [link] : []} startIndex={0} onClose={() => setOpen(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: GUTTER, paddingTop: 14 },
  picture: { height: 212, borderRadius: 18 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginTop: 16 },
  grow: { flex: 1, minWidth: 0 },
  title: { fontSize: 30, lineHeight: 35, letterSpacing: -0.6, fontWeight: Typography.bold, color: Colors.textPrimary },
  detail: { fontSize: 16, lineHeight: 22, color: Colors.textMuted, marginTop: 4 },
  edit: { width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET, alignItems: 'flex-end', justifyContent: 'center' },
  code: {
    flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 18, padding: 16, marginTop: 18,
    backgroundColor: Colors.primaryLight,
  },
  codeLabel: { fontSize: 15, lineHeight: 20, color: Colors.textPrimary },
  codeText: { fontFamily: Fonts.mono, fontSize: 21, lineHeight: 27, fontWeight: Typography.bold, color: Colors.textPrimary },
  words: { fontSize: 16, lineHeight: 22, color: Colors.textPrimary, marginBottom: 4 },
  pair: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16,
    minHeight: MIN_TOUCH_TARGET, paddingVertical: 8,
  },
  pairLabel: { flexShrink: 1, fontSize: 16, lineHeight: 22, color: Colors.textPrimary },
  pairValue: {
    flexShrink: 1, textAlign: 'right', fontSize: 16, lineHeight: 22, fontWeight: Typography.semibold,
    color: Colors.textPrimary,
  },
  pairAdd: { color: Colors.primary },
  pairLate: { color: Colors.danger },
});
