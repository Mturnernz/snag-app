import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { PrimaryButton } from '@snag/app-core/components/Grouped';
import Sheet from '@snag/app-core/components/Sheet';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Typography } from '@snag/app-core/constants/theme';

import {
  FINISH_AREAS, finishTitle, type Finish,
} from '../lib/finishes';
import type { Location } from '../types';
import FieldBox from './FieldBox';
import { Chip } from './DocumentFields';
import { chipWrap } from './RecordParts';

/**
 * A finish this home already has, used somewhere else. It is asked only where it
 * went, so its code is never typed twice. A new one goes through the walkthrough.
 */
export default function AddFinishSheet({ visible, room, finish, locations, onAdd, onClose }: {
  visible: boolean;
  /** The room it is for, `null` for the whole house. Absent when nobody has said. */
  room?: string | null;
  finish: Finish | null;
  locations: Location[];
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

  if (!chosen) return null;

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
          <View style={chipWrap}>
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
        <View style={chipWrap}>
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

const styles = StyleSheet.create({
  heading: { fontSize: 17, lineHeight: 23, fontWeight: Typography.bold, color: Colors.textPrimary, marginBottom: 8 },
  problem: { fontSize: Typography.subhead, lineHeight: 20, color: Colors.danger },
});
