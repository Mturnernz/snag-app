import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import Icon from '@snag/app-core/components/Icon';
import Sheet from '@snag/app-core/components/Sheet';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Typography } from '@snag/app-core/constants/theme';
import { useToast } from '@snag/app-core/hooks/useToast';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { getAbsentThings, getThings, markThingAbsent } from '@snag/app-core/lib/supabase';

import { OTHER_SHUT_OFF, SHUT_OFFS, shutOffsOf, USUAL_SHUT_OFFS } from '../lib/record';
import type { Thing } from '../types';
import { LinkButton, SolidButton } from './RecordParts';
import ShutOffForm from './ShutOffForm';

/** Kept with what else a home has not got, so nobody on it is asked again. */
const HOUSE = 'Whole house';

/**
 * Where to turn off the water, power and gas, one press from either tab. One not
 * recorded yet is asked for, because the day it is wanted is too late to look.
 */
export default function ShutOffsSheet({ visible, onClose, onOpen }: {
  visible: boolean; onClose: () => void; onOpen: (thingId: string) => void;
}) {
  const { activeProperty, properties } = useHousehold();
  const placeId = activeProperty?.id ?? null;
  const [found, setFound] = useState<Thing[] | 'loading' | 'failed'>('loading');
  const [noGas, setNoGas] = useState(true);
  /** What is being added: *Water*, or `true` for one still to be chosen. */
  const [adding, setAdding] = useState<string | true | null>(null);
  const { showToast } = useToast();
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (!visible || !placeId) return undefined;
    let live = true;
    setFound('loading');
    // Unread is not an answer, so a home that cannot be asked is simply asked again.
    const said = getAbsentThings(placeId).catch(() => []);
    Promise.all([getThings(placeId), said]).then(
      ([rows, absent]) => {
        if (!live) return;
        setNoGas(absent.some((one) => one.room === HOUSE && one.name === 'Gas'));
        setFound(shutOffsOf(rows));
      },
      () => { if (live) setFound('failed'); },
    );
    return () => { live = false; };
  }, [visible, placeId, tries]);

  const missing = Array.isArray(found)
    ? USUAL_SHUT_OFFS.filter((name) => !found.some((one) => one.name === name) && !(name === 'Gas' && noGas)) : [];

  async function hasNoGas() {
    if (!placeId) return;
    setNoGas(true);
    try {
      await markThingAbsent(placeId, HOUSE, 'Gas');
    } catch {
      setNoGas(false);
      showToast("Couldn't save that. Try again.");
    }
  }

  return (
    <>
      <Sheet
        visible={visible && adding === null}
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
            {missing.map((name) => (
              <Pressable
                key={name}
                onPress={() => setAdding(name)}
                style={[styles.tile, styles.missing]}
                accessibilityRole="button"
                accessibilityLabel={`Add where to turn off the ${name.toLowerCase()}`}
              >
                <Icon name={SHUT_OFFS[name].icon} size={28} color={Colors.textPrimary} />
                <View style={styles.tileWords}>
                  <Text style={[styles.name, styles.missingName]}>{name}</Text>
                  <Text style={[styles.where, styles.missingWhere]}>Not recorded yet</Text>
                </View>
                <Text style={styles.add}>Add</Text>
              </Pressable>
            ))}
            <View>
              {missing.includes('Gas') ? <LinkButton label="This home has no gas" onPress={() => { void hasNoGas(); }} /> : null}
              <LinkButton label="Add another shut-off" onPress={() => setAdding(true)} />
            </View>
          </View>
        )}
      </Sheet>
      {placeId ? (
        <ShutOffForm
          visible={visible && adding !== null}
          turnsOff={typeof adding === 'string' ? adding : null}
          propertyId={placeId}
          shutOff={null}
          onClose={() => setAdding(null)}
          onSaved={(saved) => {
            setFound((now) => shutOffsOf([...(Array.isArray(now) ? now : []), saved]));
            setAdding(null);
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
  missing: { backgroundColor: Colors.white, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#7C868A' },
  missingName: { color: Colors.textPrimary },
  missingWhere: { color: Colors.textMuted },
  add: { fontSize: 16, fontWeight: Typography.semibold, color: Colors.primary },
  where: { fontSize: 15, lineHeight: 20, color: Colors.white },
});
