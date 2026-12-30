import React, { useEffect, useState } from 'react';
import { View } from 'react-native';

import { PrimaryButton } from '@snag/app-core/components/Grouped';
import Sheet from '@snag/app-core/components/Sheet';

import { roomPicture } from '../lib/record';
import type { Location } from '../types';
import { RecordRow } from './RecordParts';

/** The rooms a document is about: as many as apply, and nothing changes until *Done*. */
export default function ChooseRoomsSheet({ visible, locations, chosen, onSave, onCancel }: {
  visible: boolean;
  locations: Location[];
  chosen: string[];
  onSave: (locationIds: string[]) => void;
  onCancel: () => void;
}) {
  const [picked, setPicked] = useState(chosen);
  useEffect(() => {
    if (visible) setPicked(chosen);
    // What it opened with; the sheet's own ticks are the answer from there.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  return (
    <Sheet
      visible={visible}
      title="Which rooms?"
      onClose={onCancel}
      footer={<PrimaryButton label="Done" onPress={() => onSave(picked)} />}
    >
      <View>
        {locations.map((room) => {
          const on = picked.includes(room.id);
          return (
            <RecordRow
              key={room.id}
              picture={roomPicture(room.name, [])}
              title={room.name}
              selected={on}
              onPress={() => setPicked(on ? picked.filter((id) => id !== room.id) : [...picked, room.id])}
            />
          );
        })}
      </View>
    </Sheet>
  );
}
