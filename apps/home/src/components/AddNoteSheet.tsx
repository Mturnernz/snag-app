import React, { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';

import { PrimaryButton } from '@snag/app-core/components/Grouped';
import Sheet from '@snag/app-core/components/Sheet';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Typography } from '@snag/app-core/constants/theme';
import { createDocument, updateThing } from '@snag/app-core/lib/supabase';

import type { DocumentFor } from '../lib/documentForm';
import { isItem, noteAdded, noteChange, noteName } from '../lib/notes';
import { hasOwnPlace, isVehicle } from '../lib/vehicles';
import type { Location, Thing } from '../types';
import { DocumentForField } from './DocumentFields';
import FieldBox from './FieldBox';

/**
 * A note in somebody's own words, and what it is about.
 *
 * About one item it joins that item's own note, so an item never has two sorts.
 * About anything else it is kept with the documents, under a name taken from its
 * first words. It has no date: a dated one about an item reads as work done.
 */
export default function AddNoteSheet({ visible, propertyId, things, locations, target, onClose, onSaved }: {
  visible: boolean;
  propertyId: string;
  /** What it can be about. */
  things: Thing[];
  locations: Location[];
  /** Already chosen, from the page it was opened on. */
  target: DocumentFor;
  onClose: () => void;
  /** The item it was added to, or the id of the document it became. */
  onSaved: (saved: { thing: Thing } | { documentId: string }) => void;
}) {
  const [note, setNote] = useState('');
  const [about, setAbout] = useState<DocumentFor>(target);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!visible) return;
    setNote('');
    setAbout(target);
    setProblem(null);
    setBusy(false);
    // Only as it opens: a re-read behind the sheet must not put the answers back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  async function save() {
    if (busy) return;
    const text = note.trim();
    if (!text) return setProblem('Write a note first.');
    const chosen = things.filter((t) => about.thingIds.includes(t.id));
    const item = chosen.length === 1 && about.locationIds.length === 0 && isItem(chosen[0]) ? chosen[0] : null;
    const joined = item ? noteAdded(item, text) : null;
    if (item && joined === null) {
      return setProblem(`The note on ${item.name ?? 'that item'} is full. Shorten this one, or edit the note there first.`);
    }
    setBusy(true);
    setProblem(null);
    try {
      if (item) onSaved({ thing: await updateThing(item.id, noteChange(item, joined!)) });
      else {
        onSaved({
          documentId: await createDocument({
            kind: 'note', name: noteName(text), notes: text, fromName: null, dated: null, amount: null, endsOn: null,
            propertyId, photoPaths: [], documentPaths: [], ...about,
          }),
        });
      }
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Couldn't save that. Try again.");
    } finally {
      setBusy(false);
    }
    return undefined;
  }

  return (
    <Sheet
      visible={visible}
      title="Add a note"
      onClose={onClose}
      footer={<PrimaryButton label="Save" busy={busy} onPress={save} />}
    >
      {problem ? <Text style={styles.problem} accessibilityRole="alert">{problem}</Text> : null}
      <FieldBox label="Note" value={note} onChange={setNote} multiline autoFocus />
      <DocumentForField
        value={about}
        onChange={setAbout}
        things={things}
        locations={locations}
        wholeHouseOffered={!things.some((t) => isVehicle(t) && hasOwnPlace(t))}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({ problem: { fontSize: Typography.subhead, lineHeight: 20, color: Colors.danger } });
