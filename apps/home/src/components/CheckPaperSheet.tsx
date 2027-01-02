import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { PaperToCheck, SavedDetails } from '@snag/supabase-queries';
import { formatExactDate, formatMoney, matchDocument } from '@snag/supabase-queries';
import ConfirmDialog from '@snag/app-core/components/ConfirmDialog';
import { renovations } from '@snag/integrations';
import { PrimaryButton } from '@snag/app-core/components/Grouped';
import Sheet from '@snag/app-core/components/Sheet';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Spacing, Typography } from '@snag/app-core/constants/theme';
import { deleteDocument, deleteStoredFiles, readDocument, setDocumentFor, updateDocument } from '@snag/app-core/lib/supabase';

import { FOR_NOTHING, type DocumentFor } from '../lib/documentForm';
import { labelReadingEnabled } from '../lib/labelReading';
import { hasOwnPlace, isVehicle } from '../lib/vehicles';
import { DOCUMENT_KIND_LABELS, DOCUMENT_KINDS, type DocumentKind, type Location, type Thing } from '../types';
import { Chip, DocumentForField } from './DocumentFields';
import { LinkButton, RecordRow } from './RecordParts';
import RenovationField, { NO_RENOVATION, type RenovationAnswer } from './RenovationField';

/** One emailed paper: what it is, and what it is for. *Save* saves this one, so nothing chosen here is lost by leaving. */
export default function CheckPaperSheet({ paper, things, locations, onClose, onOpen, onDone }: {
  paper: PaperToCheck | null;
  things: Thing[];
  locations: Location[];
  onClose: () => void;
  onOpen: (documentId: string) => void;
  /** Saved or deleted, in the word to say so. */
  onDone: (said: string) => void;
}) {
  const [kind, setKind] = useState<DocumentKind>('other');
  const [target, setTarget] = useState<DocumentFor>(FOR_NOTHING);
  const [reno, setReno] = useState<RenovationAnswer>(NO_RENOVATION);
  const [details, setDetails] = useState<Omit<SavedDetails, 'kind'> | null>(null);
  const [busy, setBusy] = useState<'' | 'saving' | 'reading'>('');
  const [problem, setProblem] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const id = paper?.document.id ?? null;

  useEffect(() => {
    if (!paper) return;
    const { kind: was, name, fromName, dated, amount, endsOn, notes, private: hidden } = paper.document;
    setKind(was);
    setDetails({ name, fromName, dated, amount, endsOn, notes, private: hidden });
    setTarget(paper.target ?? FOR_NOTHING);
    setReno(NO_RENOVATION);
    setBusy('');
    setProblem(null);
    setDeleting(false);
    // Once per paper: a refresh behind the sheet must not undo a choice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (!paper || !details) return null;
  const { document } = paper;
  const pages = [...document.photoPaths, ...document.documentPaths];

  async function readAgain() {
    setBusy('reading');
    setProblem(null);
    try {
      const said = await readDocument(pages);
      if (!said) throw new Error("This paper couldn't be made out. Choose what it is yourself.");
      setKind(said.kind);
      setDetails((now) => now && {
        ...now, name: said.name || now.name, fromName: said.fromName, dated: said.dated, amount: said.amount, endsOn: said.endsOn,
      });
      const match = matchDocument(said, things);
      setTarget((now) => (now.wholeHouse || now.thingIds.length + now.locationIds.length > 0 ? now
        : match ? { ...FOR_NOTHING, thingIds: match.things.map((t) => t.id) } : { ...FOR_NOTHING, wholeHouse: said.wholeHouse }));
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "This paper couldn't be read.");
    } finally {
      setBusy('');
    }
  }

  async function save() {
    if (!details) return;
    if (!reno.projectId && !target.wholeHouse && target.thingIds.length + target.locationIds.length === 0) {
      setProblem('Choose what it is for first.');
      return;
    }
    setBusy('saving');
    setProblem(null);
    try {
      const changed = kind !== document.kind || details.name !== document.name || details.fromName !== document.fromName
        || details.dated !== document.dated || details.amount !== document.amount || details.endsOn !== document.endsOn;
      if (changed) await updateDocument(document.id, { ...details, kind });
      if (reno.projectId) await renovations.setDocument(document.id, reno.projectId, reno.paid);
      // Last, because this is what takes it off the page.
      await setDocumentFor(document.id, target.wholeHouse, target.thingIds, target.locationIds);
      onDone('Saved');
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Couldn't save that. Try again.");
      setBusy('');
    }
  }

  async function remove() {
    setDeleting(false);
    try {
      await deleteStoredFiles(await deleteDocument(document.id));
      onDone('Deleted');
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Couldn't delete that. Try again.");
    }
  }

  return (
    <>
      <Sheet
        visible={!deleting}
        title={details.name}
        onClose={onClose}
        footer={<PrimaryButton label="Save" busy={busy === 'saving'} disabled={busy === 'reading'} onPress={save} />}
      >
        <Text style={styles.hint}>
          {[details.fromName, formatExactDate(details.dated), formatMoney(details.amount)].filter(Boolean).join(', ')
            || (document.emailedState === 'read' ? 'No date or business on it' : 'Not read yet')}
        </Text>
        {paper.copyOf ? <Text style={styles.hint}>{`Looks the same as ${paper.copyOf.name}, already in your documents.`}</Text> : null}
        {problem ? <Text style={styles.problem} accessibilityRole="alert">{problem}</Text> : null}
        <RecordRow title="Open the paper" onPress={() => onOpen(document.id)} />
        {document.emailedState !== 'read' && pages.length > 0 && labelReadingEnabled() ? (
          <LinkButton label={busy === 'reading' ? 'Reading' : 'Read it again'} onPress={() => { if (!busy) void readAgain(); }} />
        ) : null}
        <DocumentForField
          value={target}
          onChange={(next) => {
            setProblem(null);
            setTarget(next);
          }}
          things={things}
          locations={locations}
          wholeHouseOffered={!things.some((t) => isVehicle(t) && hasOwnPlace(t))}
        />
        <View style={styles.field}>
          <Text style={styles.label}>Type</Text>
          <View style={styles.chips}>
            {DOCUMENT_KINDS.filter((one) => one !== 'note').map((one) => (
              <Chip key={one} label={DOCUMENT_KIND_LABELS[one]} on={kind === one} onPress={() => setKind(one)} />
            ))}
          </View>
        </View>
        <RenovationField
          propertyId={document.propertyId}
          value={reno}
          onChange={(next) => {
            setProblem(null);
            setReno(next);
          }}
          invoice={kind === 'receipt'}
          cost={details.amount === null ? '' : String(details.amount)}
        />
        <LinkButton label="Delete" colour={Colors.danger} onPress={() => setDeleting(true)} />
      </Sheet>
      <ConfirmDialog
        visible={deleting}
        title={`Delete ${details.name}?`}
        message="This deletes it for everyone in this home. The email is still in your inbox."
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleting(false)}
        onConfirm={() => { void remove(); }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  hint: { fontSize: Typography.subhead, lineHeight: 20, color: Colors.textMuted },
  problem: { fontSize: Typography.subhead, lineHeight: 20, color: Colors.danger },
  field: { gap: Spacing.xs },
  label: { fontSize: 14, lineHeight: 19, fontWeight: Typography.semibold, color: Colors.textPrimary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
