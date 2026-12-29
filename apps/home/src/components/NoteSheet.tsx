import React, { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';

import { PrimaryButton } from '@snag/app-core/components/Grouped';
import Sheet from '@snag/app-core/components/Sheet';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Typography } from '@snag/app-core/constants/theme';
import { updateThing } from '@snag/app-core/lib/supabase';

import { NOTE_LIMIT, noteInSpec, noteOf } from '../lib/notes';
import type { Thing } from '../types';
import FieldBox from './FieldBox';

/** An item's note, in the words of whoever writes it. Saved empty, it is deleted. */
export default function NoteSheet({ visible, thing, onClose, onSaved }: {
  visible: boolean;
  thing: Thing;
  onClose: () => void;
  onSaved: (next: Thing, words: string) => void;
}) {
  const saved = noteOf(thing);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!visible) return;
    setNote(saved);
    setProblem(null);
    setBusy(false);
    // Only as it opens: a re-read of the item must not replace what is being typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  async function save() {
    if (busy) return;
    const text = note.trim();
    if (text === saved) {
      if (text) onClose();
      else setProblem('Write a note first.');
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const next = await updateThing(thing.id, noteInSpec(thing)
        ? (text ? { spec: { note: text } } : { clearSpec: ['note'] })
        : { notes: text || null });
      onSaved(next, text ? 'Note saved' : 'Note deleted');
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Couldn't save that. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      visible={visible}
      title={saved ? 'Edit note' : 'Add a note'}
      onClose={onClose}
      footer={<PrimaryButton label="Save" busy={busy} onPress={save} />}
    >
      {problem ? <Text style={styles.problem} accessibilityRole="alert">{problem}</Text> : null}
      <FieldBox label="Note" value={note} onChange={setNote} multiline maxLength={NOTE_LIMIT} autoFocus />
    </Sheet>
  );
}

const styles = StyleSheet.create({ problem: { fontSize: Typography.subhead, lineHeight: 20, color: Colors.danger } });
