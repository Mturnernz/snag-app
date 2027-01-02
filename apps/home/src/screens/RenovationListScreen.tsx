import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import EmptyState from '@snag/app-core/components/EmptyState';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Spacing, Typography } from '@snag/app-core/constants/theme';
import { useEdgeInsets } from '@snag/app-core/hooks/useEdgeInsets';

import { AddFoot, CircleButton, GUTTER, LinkButton, Section } from '../components/RecordParts';
import { useRenovationRows } from '../components/RenovationRows';
import { useAdd } from '../hooks/useAdd';
import { useRenovation } from '../hooks/useRenovation';
import { isFinish } from '../lib/finishes';
import type { RootStackParamList, Thing } from '../types';

const TITLES = { invoices: 'Invoices', documents: 'Documents', items: 'Items' };
const SORTS: { title: string; holds: (thing: Thing) => boolean }[] = [
  { title: 'Appliances', holds: (one) => one.kind === 'appliance' },
  { title: 'Finishes', holds: isFinish },
  { title: 'Fittings', holds: (one) => one.kind === 'fitting' },
  { title: 'Other items', holds: (one) => one.kind !== 'appliance' && one.kind !== 'fitting' && !isFinish(one) },
];

/** Every invoice, document or item on a renovation. A card over its page, closed with its x. */
export default function RenovationListScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { projectId, show } = useRoute<RouteProp<RootStackParamList, 'RenovationList'>>().params;
  const edge = useEdgeInsets();
  const read = useRenovation(projectId, navigation);
  const { page, things, failed, load } = read;
  const project = page?.project ?? null;
  const rows = useRenovationRows(read);
  const adding = useAdd({
    things,
    renovation: project,
    place: project ? { id: project.propertyId, householdId: project.householdId } : null,
    onAdded: load,
  });
  const close = () => navigation.goBack();
  const sorts = SORTS.map(({ title, holds }) => ({ title, held: rows.items.filter(holds) })).filter((one) => one.held.length > 0);

  return (
    <View style={[styles.behind, { paddingTop: edge.top + 28 }]} accessibilityViewIsModal>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={close}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        focusable={false}
      />
      <View style={styles.card}>
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.title} accessibilityRole="header">{TITLES[show]}</Text>
          {project ? <Text style={styles.detail}>{project.name}</Text> : null}
          {!page && failed ? (
            <EmptyState
              icon="projects"
              title={`Couldn't load the ${show}`}
              message="Check your connection. Nothing has been lost."
              actionLabel="Try again"
              onAction={load}
            />
          ) : !page ? <ActivityIndicator color={Colors.primary} style={styles.waiting} accessibilityLabel="Loading" /> : null}
          {page && show === 'invoices' ? <View style={styles.rows}>{rows.invoiceRows}</View> : null}
          {page && show === 'documents' ? <View style={styles.rows}>{rows.paperRows}</View> : null}
          {page && show === 'items' ? (
            <>
              {rows.chooseItems ? <LinkButton label="Choose from your records" onPress={rows.chooseItems} /> : null}
              {sorts.map(({ title, held }) => (
                <Section key={title} title={title}>{held.map(rows.itemRow)}</Section>
              ))}
            </>
          ) : null}
        </ScrollView>
        <CircleButton icon="close" side="right" inCard onPress={close} accessibilityLabel="Close" />
        <AddFoot onPress={adding.menu} />
      </View>
      {rows.sheets}
      {adding.sheets}
    </View>
  );
}

const styles = StyleSheet.create({
  behind: { flex: 1, backgroundColor: Colors.scrim },
  card: {
    flex: 1, borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: 'hidden', backgroundColor: Colors.background,
  },
  content: { padding: GUTTER, paddingTop: 20, flexGrow: 1 },
  title: {
    marginRight: 56, fontSize: 30, lineHeight: 35, letterSpacing: -0.6, fontWeight: Typography.bold, color: Colors.textPrimary,
  },
  detail: { marginRight: 56, fontSize: 16, lineHeight: 22, color: Colors.textMuted, marginTop: 2 },
  rows: { marginTop: 12 },
  waiting: { marginTop: Spacing.xxxl },
});
