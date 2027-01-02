import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';

import { PrimaryButton } from '@snag/app-core/components/Grouped';
import Sheet from '@snag/app-core/components/Sheet';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Typography } from '@snag/app-core/constants/theme';

import FieldBox from './FieldBox';
import { Chip } from './DocumentFields';
import { chipWrap, LinkButton } from './RecordParts';

/**
 * What a new job is asked, and nothing more: what is wrong, and which room.
 *
 * After a photo the job is already being saved, so neither has to be answered
 * and leaving keeps what was typed. Without one the words are the job.
 */
export default function NewJobSheet({
  open, uri, saving, rooms, room: at, about, onTakePhoto, onChoosePhoto, onRetry, onSave, onLeave,
}: {
  open: 'photo' | 'words' | null;
  uri: string | null;
  saving: 'saving' | 'saved' | 'failed';
  rooms: string[];
  /** The room it starts in. */
  room: string | null;
  /** The item it is about, by name. */
  about: string | null;
  onTakePhoto: () => void;
  onChoosePhoto: () => void;
  onRetry: () => void;
  /** Throws with a sentence, which is shown here with everything still typed. */
  onSave: (words: string, room: string | null) => Promise<void>;
  onLeave: (words: string, room: string | null) => void;
}) {
  const [words, setWords] = useState('');
  const [room, setRoom] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const visible = open !== null;
  useEffect(() => {
    if (!visible) return;
    setWords('');
    setRoom(at);
    setProblem(null);
    setBusy(false);
    // Set up once per opening: taking a photo after typing keeps the words.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const photo = open === 'photo';
  const failed = photo && saving === 'failed';

  async function save() {
    if (busy) return;
    const said = words.trim();
    if (!said && (!photo || failed)) {
      setProblem('Say what is wrong first.');
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await onSave(said, room);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Couldn't save that. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      visible={visible}
      title={photo ? 'New job' : 'What is the job?'}
      subtitle={about ? `About the ${about}` : null}
      closeLabel={photo && !failed ? 'Close' : 'Cancel'}
      onClose={() => onLeave(words.trim(), room)}
      footer={<PrimaryButton label={failed ? 'Add without the photo' : photo ? 'Done' : 'Add job'} busy={busy} onPress={save} />}
    >
      {photo ? (
        <View style={styles.photo}>
          {uri ? <Image source={{ uri }} style={styles.thumb} resizeMode="cover" accessibilityLabel="The photo just taken" /> : null}
          <View style={styles.said}>
            {saving === 'saving' ? (
              <View style={styles.saving}>
                <ActivityIndicator color={Colors.primary} />
                <Text style={styles.quiet}>Saving the photo</Text>
              </View>
            ) : failed ? (
              <>
                <Text style={styles.problem} accessibilityRole="alert">The photo did not upload.</Text>
                <LinkButton label="Try again" onPress={onRetry} />
              </>
            ) : <Text style={styles.quiet}>Saved. Add what you know, or leave it.</Text>}
          </View>
        </View>
      ) : null}
      {problem ? <Text style={styles.problem} accessibilityRole="alert">{problem}</Text> : null}
      <FieldBox
        label={photo ? 'What is wrong?' : 'What needs doing?'}
        value={words}
        onChange={(next) => { setWords(next); setProblem(null); }}
        multiline
        autoFocus={!photo}
        maxLength={2000}
      />
      {rooms.length > 0 ? (
        <View style={styles.rooms}>
          <Text style={styles.label}>Which room?<Text style={styles.optional}> (optional)</Text></Text>
          <View style={chipWrap}>
            {rooms.map((name) => (
              <Chip key={name} label={name} on={room === name} onPress={() => setRoom(room === name ? null : name)} />
            ))}
          </View>
        </View>
      ) : null}
      {photo ? null : (
        <View style={styles.instead}>
          <LinkButton label="Take a photo" onPress={onTakePhoto} />
          <LinkButton label="Choose a photo" onPress={onChoosePhoto} />
        </View>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  photo: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  thumb: { width: 84, height: 72, borderRadius: 14, backgroundColor: Colors.well },
  said: { flex: 1, minWidth: 0 },
  saving: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  quiet: { flexShrink: 1, fontSize: 16, lineHeight: 22, color: Colors.textMuted },
  problem: { fontSize: Typography.subhead, lineHeight: 20, color: Colors.danger },
  rooms: { gap: 8 },
  label: { fontSize: 14, lineHeight: 19, fontWeight: Typography.semibold, color: Colors.textPrimary },
  optional: { fontWeight: Typography.regular, color: Colors.textMuted },
  instead: { flexDirection: 'row', gap: 20 },
});
