import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import Icon from '@snag/app-core/components/Icon';
import Sheet from '@snag/app-core/components/Sheet';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Typography } from '@snag/app-core/constants/theme';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { getThings } from '@snag/app-core/lib/supabase';

import { OTHER_SHUT_OFF, SHUT_OFFS, shutOffsOf } from '../lib/record';
import type { Thing } from '../types';
import { LinkButton, SolidButton } from './RecordParts';
import ShutOffForm from './ShutOffForm';

/** Where to turn off the water, power and gas, one press from either tab. */
export default function ShutOffsSheet({ visible, onClose, onOpen }: {
  visible: boolean; onClose: () => void; onOpen: (thingId: string) => void;
}) {
  const { activeProperty, properties } = useHousehold();
  const placeId = activeProperty?.id ?? null;
  const [found, setFound] = useState<Thing[] | 'loading' | 'failed'>('loading');
  const [adding, setAdding] = useState(false);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (!visible || !placeId) return undefined;
    let live = true;
    setFound('loading');
    getThings(placeId).then(
      (rows) => { if (live) setFound(shutOffsOf(rows)); },
      () => { if (live) setFound('failed'); },
    );
    return () => { live = false; };
  }, [visible, placeId, tries]);

  return (
    <>
      <Sheet
        visible={visible && !adding}
        title="Shut-offs"
        subtitle={properties.length > 1 ? activeProperty?.name : null}
        onClose={onClose}
        closeLabel="Close"
      >
        {found === 'loading' ? <ActivityIndicator color={Colors.primary} /> : found === 'failed' ? (
          <View style={styles.block}>
            <Text style={styles.words}>Couldn't load the shut-offs. Check your connection.</Text>
            <SolidButton label="Try again" onPress={() => setTries((n) => n + 1)} full />
          </View>
        ) : (
          <View style={styles.block}>
            {found.map((one) => {
              const look = SHUT_OFFS[one.name ?? ''] ?? OTHER_SHUT_OFF;
              return (
                <Pressable
                  key={one.id}
                  onPress={() => onOpen(one.id)}
                  style={[styles.tile, { backgroundColor: look.colour }]}
                  accessibilityRole="button"
                  accessibilityLabel={`${one.name}, ${one.spec.where ?? ''}`}
                >
                  <Icon name={look.icon} size={28} color={Colors.white} />
                  <View style={styles.tileWords}>
                    <Text style={styles.name}>{one.name}</Text>
                    {one.spec.where ? <Text style={styles.where}>{one.spec.where}</Text> : null}
                  </View>
                  <Icon name="chevron-right" size={18} color={Colors.white} />
                </Pressable>
              );
            })}
            {found.length === 0 ? (
              <>
                <Text style={styles.words}>No shut-offs recorded.</Text>
                <SolidButton label="Add a shut-off" onPress={() => setAdding(true)} full />
              </>
            ) : <LinkButton label="Add a shut-off" onPress={() => setAdding(true)} />}
          </View>
        )}
      </Sheet>
      {placeId ? (
        <ShutOffForm
          visible={visible && adding}
          propertyId={placeId}
          shutOff={null}
          onClose={() => setAdding(false)}
          onSaved={(saved) => {
            setFound((now) => shutOffsOf([...(Array.isArray(now) ? now : []), saved]));
            setAdding(false);
          }}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  block: { gap: 10 },
  words: { fontSize: 16, lineHeight: 22, color: Colors.textPrimary },
  tile: {
    flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 78, paddingHorizontal: 18, paddingVertical: 12,
    borderRadius: 18,
  },
  tileWords: { flex: 1, minWidth: 0 },
  name: { fontSize: 20, lineHeight: 26, fontWeight: Typography.bold, color: Colors.white },
  where: { fontSize: 15, lineHeight: 20, color: Colors.white },
});
