import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { renovationCosts } from '@snag/supabase-queries';
import ConfirmDialog from '@snag/app-core/components/ConfirmDialog';
import EmptyState from '@snag/app-core/components/EmptyState';
import PhotoViewer from '@snag/app-core/components/PhotoViewer';
import Sheet from '@snag/app-core/components/Sheet';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Spacing, Typography } from '@snag/app-core/constants/theme';
import { useToast } from '@snag/app-core/hooks/useToast';
import { showAlert } from '@snag/app-core/lib/alert';
import { deleteStoredFiles } from '@snag/app-core/lib/supabase';
import { renovations } from '@snag/integrations';

import { FactLine } from '../components/InvoiceSheet';
import PicturePage from '../components/PicturePage';
import { AddFoot, iconPicture, LinkButton, RecordRow, Section } from '../components/RecordParts';
import { useRenovationRows } from '../components/RenovationRows';
import RenovationSheet from '../components/RenovationSheet';
import { useAdd } from '../hooks/useAdd';
import { useRenovation } from '../hooks/useRenovation';
import { dollars, renovationPicture, whenWords } from '../lib/renovations';
import type { RootStackParamList } from '../types';

/** How many of each are on the page before *See all*. */
const FIRST = 3;

/**
 * One renovation: what it has cost, its invoices, its documents and what went in
 * (the owner's decision: those four and nothing else). Everything about quotes,
 * stages and what is expected is Snag Projects'.
 */
export default function RenovationScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { projectId } = useRoute<RouteProp<RootStackParamList, 'Renovation'>>().params;
  const { showToast } = useToast();
  const read = useRenovation(projectId, navigation);
  const { page, things, urls, failed, load } = read;
  const project = page?.project ?? null;
  const rows = useRenovationRows(read);
  const adding = useAdd({
    things,
    renovation: project,
    place: project ? { id: project.propertyId, householdId: project.householdId } : null,
    onAdded: load,
  });
  const [open, setOpen] = useState<'menu' | 'edit' | 'delete' | null>(null);
  const [viewing, setViewing] = useState(false);

  async function remove() {
    setOpen(null);
    try {
      await deleteStoredFiles(await renovations.remove(projectId));
      showToast('Deleted');
      navigation.goBack();
    } catch (err) {
      showAlert("Couldn't delete that", err instanceof Error ? err.message : 'Please try again.');
    }
  }

  if (!page || !project) {
    return (
      <PicturePage modal picture={iconPicture('projects')} title="Renovation">
        {failed ? (
          <EmptyState
            icon="projects"
            title="Couldn't load this renovation"
            message="Check your connection. Nothing has been lost."
            actionLabel="Try again"
            onAction={load}
          />
        ) : <ActivityIndicator color={Colors.primary} style={styles.waiting} accessibilityLabel="Loading" />}
      </PicturePage>
    );
  }

  const costs = renovationCosts(page);
  const over = costs.left !== null && costs.left < 0;
  const photos = page.photos.map((path) => urls[path]).filter(Boolean);
  const cover = page.photos[0] ?? null;
  const more = (show: RootStackParamList['RenovationList']['show'], count: number) => (count > FIRST ? (
    <LinkButton label={`See all ${count} ${show}`} onPress={() => navigation.navigate('RenovationList', { projectId, show })} />
  ) : null);

  return (
    <View style={styles.over}>
      <PicturePage
        modal
        picture={renovationPicture(project.name, page.rooms, cover, things)}
        url={urls[cover ?? '']}
        onPicture={photos.length > 0 ? () => setViewing(true) : undefined}
        pictureLabel={photos.length === 1 ? 'Open the photo' : `Open the ${photos.length} photos`}
        title={project.name}
        detail={whenWords(project)}
        onEdit={() => setOpen('menu')}
        editLabel="Edit this renovation"
        footer={<AddFoot onPress={adding.menu} />}
      >
        <Section title="Costs">
          {costs.total === null ? (
            <Text style={styles.none}>No invoices yet. Add one and its amount is counted here.</Text>
          ) : (
            <>
              <Text style={styles.figure}>{dollars(costs.total)}</Text>
              <Text style={styles.under}>Total invoiced, including GST</Text>
              <FactLine label="Paid" value={dollars(costs.paid)} />
              <FactLine label="To pay" value={dollars(costs.toPay)} />
            </>
          )}
          {costs.budget === null ? (
            <LinkButton label="Set a budget" onPress={() => setOpen('edit')} />
          ) : (
            <>
              <FactLine label="Budget" value={dollars(costs.budget)} />
              {costs.total === null ? null : (
                <FactLine
                  label={over ? 'Over budget' : 'Left'}
                  value={dollars(Math.abs(costs.left!))}
                  colour={over ? Colors.due.soonFg : undefined}
                />
              )}
            </>
          )}
        </Section>

        {rows.invoiceRows.length > 0 ? (
          <Section title="Invoices">
            {rows.invoiceRows.slice(0, FIRST)}
            {more('invoices', rows.invoiceRows.length)}
          </Section>
        ) : null}

        <Section title="Documents">
          {rows.paperRows.length === 0 ? <Text style={styles.none}>No documents. Add a quote, a plan or a consent.</Text> : null}
          {rows.paperRows.slice(0, FIRST)}
          {more('documents', rows.paperRows.length)}
        </Section>

        <Section title="Items">
          {rows.items.length === 0 ? <Text style={styles.none}>No items. Add what was put in, such as a tap or a paint.</Text> : null}
          {rows.items.slice(0, FIRST).map(rows.itemRow)}
          {more('items', rows.items.length)}
          {rows.chooseItems ? <LinkButton label="Choose from your records" onPress={rows.chooseItems} /> : null}
        </Section>
      </PicturePage>

      {rows.sheets}
      {adding.sheets}
      <Sheet visible={open === 'menu'} title={project.name} onClose={() => setOpen(null)}>
        <View>
          <RecordRow title="Edit the details" onPress={() => setOpen('edit')} />
          <RecordRow title="Delete" onPress={() => setOpen('delete')} />
        </View>
      </Sheet>
      <RenovationSheet
        visible={open === 'edit'}
        project={project}
        propertyId={project.propertyId}
        onClose={() => setOpen(null)}
        onSaved={() => {
          setOpen(null);
          showToast('Saved');
          void load();
        }}
      />
      <ConfirmDialog
        visible={open === 'delete'}
        title={`Delete ${project.name}?`}
        message={'This deletes its costs and any files kept only on it, for everyone in this home. '
          + 'Documents and items you added to your records stay.'}
        confirmLabel="Delete"
        confirmText={page.invoices.length + page.papers.length + page.photos.length > 0 ? project.name : undefined}
        destructive
        onCancel={() => setOpen(null)}
        onConfirm={() => { void remove(); }}
      />
      <PhotoViewer visible={viewing} photos={photos} startIndex={0} onClose={() => setViewing(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  over: { flex: 1 },
  waiting: { marginTop: Spacing.xxxl },
  figure: { fontSize: 34, lineHeight: 41, letterSpacing: -0.8, fontWeight: Typography.bold, color: Colors.textPrimary },
  under: { fontSize: 16, lineHeight: 22, color: Colors.textPrimary, marginBottom: 6 },
  none: { fontSize: 16, lineHeight: 22, color: Colors.textPrimary },
});
