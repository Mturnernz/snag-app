import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { PrimaryButton } from '@snag/app-core/components/Grouped';
import Sheet from '@snag/app-core/components/Sheet';
import { Text } from '@snag/app-core/components/Text';
import { Colors, MIN_TOUCH_TARGET, Typography } from '@snag/app-core/constants/theme';

import {
  FINISH_AREAS, FINISH_TYPES, finishPicture, finishRooms, finishTitle, type Finish, type FinishType,
} from '../lib/finishes';
import type { Location } from '../types';
import FieldBox from './FieldBox';
import { RecordRow } from './RecordParts';

/**
 * A finish for a room: one this home already has, or a new one.
 *
 * One already recorded is chosen and then asked only where it went, so its code
 * is never typed twice. A new one goes to the walkthrough (`onNew`).
 */
export default function AddFinishSheet({ visible, finishes, room, finish = null, urls = {}, locations, onNew, onAdd, onClose }: {
  visible: boolean;
  finishes: Finish[];
  /** The room it is for, `null` for the whole house. Absent when nobody has said. */
  room?: string | null;
  /** Already chosen: straight to where it went. */
  finish?: Finish | null;
  urls?: Record<string, string>;
  locations: Location[];
  onNew: (type: FinishType) => void;
  /** Resolves false when it was refused, which keeps what was chosen here. */
  onAdd: (finish: Finish, room: string | null, areas: string[]) => Promise<boolean>;
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState<Finish | null>(null);
  const [place, setPlace] = useState<string | null | undefined>(undefined);
  const [areas, setAreas] = useState<string[]>([]);
  const [other, setOther] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!visible) return;
    setChosen(finish);
    setPlace(room);
    setAreas([]);
    setOther('');
    setProblem(null);
    setBusy(false);
    // Only as it opens: a re-read behind the sheet must not put the answers back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  async function save() {
    if (!chosen || busy) return;
    if (place === undefined) {
      setProblem('Choose a room.');
      return;
    }
    setBusy(true);
    try {
      if (await onAdd(chosen, place, other.trim() ? [...areas, other.trim()] : areas)) onClose();
    } finally {
      setBusy(false);
    }
  }

  if (!chosen) {
    return (
      <Sheet visible={visible} title="Add a finish" onClose={onClose}>
        <View>
          <Text style={styles.heading} accessibilityRole="header">{finishes.length > 0 ? 'A new one' : 'What is it?'}</Text>
          <View style={styles.chips}>
            {FINISH_TYPES.map((type) => <Chip key={type} label={type} onPress={() => onNew(type)} />)}
          </View>
        </View>
        {finishes.length > 0 ? (
          <View>
            <Text style={styles.heading} accessibilityRole="header">One already recorded</Text>
            {finishes.map((one) => {
              const picture = finishPicture(one);
              return (
                <RecordRow
                  key={one.id}
                  picture={picture}
                  url={urls[picture.path ?? '']}
                  title={finishTitle(one)}
                  detail={finishRooms(one)}
                  onPress={() => setChosen(one)}
                />
              );
            })}
          </View>
        ) : null}
      </Sheet>
    );
  }

  return (
    <Sheet
      visible={visible}
      title={finishTitle(chosen)}
      subtitle={chosen.code && chosen.code !== chosen.name ? chosen.code : null}
      onClose={onClose}
      footer={<PrimaryButton label="Add" busy={busy} onPress={save} />}
    >
      {problem ? <Text style={styles.problem} accessibilityRole="alert">{problem}</Text> : null}
      {room === undefined ? (
        <View>
          <Text style={styles.heading} accessibilityRole="header">Which room?</Text>
          <View style={styles.chips}>
            {locations.map((one) => (
              <Chip
                key={one.id}
                label={one.name}
                on={place === one.name}
                onPress={() => { setPlace(one.name); setProblem(null); }}
              />
            ))}
          </View>
        </View>
      ) : null}
      <View>
        <Text style={styles.heading} accessibilityRole="header">
          {room ? `Where did it go in ${room}?` : 'Where did it go?'}
        </Text>
        <View style={styles.chips}>
          {FINISH_AREAS[chosen.type].map((area) => (
            <Chip
              key={area}
              label={area}
              on={areas.includes(area)}
              onPress={() => setAreas((now) => (now.includes(area) ? now.filter((a) => a !== area) : [...now, area]))}
            />
          ))}
        </View>
      </View>
      <FieldBox label="Somewhere else" value={other} onChange={setOther} maxLength={60} />
    </Sheet>
  );
}

function Chip({ label, on, onPress }: { label: string; on?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, on && styles.chipOn]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={on === undefined ? undefined : { selected: on }}
    >
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  heading: { fontSize: 17, lineHeight: 23, fontWeight: Typography.bold, color: Colors.textPrimary, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: MIN_TOUCH_TARGET, paddingHorizontal: 16, borderRadius: MIN_TOUCH_TARGET / 2,
    backgroundColor: Colors.well, justifyContent: 'center',
  },
  chipOn: { backgroundColor: Colors.selected },
  chipText: { fontSize: 16, fontWeight: Typography.semibold, color: Colors.textPrimary },
  chipTextOn: { color: Colors.onSelected },
  problem: { fontSize: Typography.subhead, lineHeight: 20, color: Colors.danger },
});
