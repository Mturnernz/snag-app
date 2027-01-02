import React, { useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import type { RenovationPage, RenovationPaper } from '@snag/supabase-queries';
import LinkAssetsSheet from '@snag/app-core/components/LinkAssetsSheet';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Typography } from '@snag/app-core/constants/theme';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { useToast } from '@snag/app-core/hooks/useToast';
import { showAlert } from '@snag/app-core/lib/alert';
import { updateThing } from '@snag/app-core/lib/supabase';

import { openFile } from '../lib/openFile';
import { itemPicture, itemsOf, onDay } from '../lib/record';
import { dollars, documentsIn, invoiceLine, invoiceTitle, itemsIn, owedWords } from '../lib/renovations';
import type { HouseDocument, ProjectQuote, RootStackParamList, Thing } from '../types';
import { DOCUMENT_KIND_LABELS } from '../types';
import { documentPicture } from './DocumentRow';
import InvoiceSheet from './InvoiceSheet';
import PaperThumb from './PaperThumb';
import { RecordRow } from './RecordParts';

function InvoiceRow({ invoice, onPress }: { invoice: ProjectQuote; onPress: () => void }) {
  const owed = owedWords(invoice);
  const line = invoiceLine(invoice);
  const amount = invoice.amountIncl === null ? 'No amount' : dollars(invoice.amountIncl);
  return (
    <RecordRow
      title={invoiceTitle(invoice)}
      detail={line}
      under={owed ? (
        <Text style={owed.late ? { color: Colors.danger, fontWeight: Typography.semibold } : null}>{owed.words}</Text>
      ) : null}
      accessibilityLabel={[invoiceTitle(invoice), line, amount, owed?.words].filter(Boolean).join(', ')}
      amount={amount}
      onPress={onPress}
    />
  );
}

/** A file kept in Snag Projects: it has no page here, so it opens itself. */
export function PaperRow({ paper, tag }: { paper: RenovationPaper; tag?: boolean }) {
  const photo = /\.(jpe?g|png|webp|heic)$/i.test(paper.path);
  return (
    <RecordRow
      lead={<PaperThumb photo={photo ? paper.path : undefined} pdf={photo ? undefined : paper.path} icon="document" />}
      title={paper.name}
      detail={[paper.detail, paper.dated ? onDay(paper.dated) : null].filter(Boolean).join(', ')}
      accessibilityLabel={`Open ${paper.name}`}
      tag={tag ? { name: paper.projectName, more: 0 } : null}
      onPress={() => { void openFile(paper.path); }}
    />
  );
}

/** The rows of a renovation, the same on its page and on the page that lists them all. */
export function useRenovationRows({ page, documents, things, urls, load }: {
  page: RenovationPage | null;
  documents: HouseDocument[];
  things: Thing[];
  urls: Record<string, string>;
  load: () => Promise<void>;
}) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { locations } = useHousehold();
  const { showToast } = useToast();
  const [shown, setShown] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [saving, setSaving] = useState(false);
  const projectId = page?.project.id ?? '';
  const items = itemsOf(things);
  const inIt = itemsIn(items, projectId);
  const open = (documentId: string) => navigation.navigate('DocumentDetail', { documentId });

  /** Only the ones that changed are written, one after another. */
  async function choose(ids: string[]) {
    setSaving(true);
    try {
      for (const one of items) {
        const now = ids.includes(one.id);
        if (now !== (one.projectId === projectId)) await updateThing(one.id, { projectId: now ? projectId : null });
      }
      setChoosing(false);
      showToast('Saved');
    } catch (err) {
      showAlert("Couldn't save all of those", err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setSaving(false);
      await load();
    }
  }

  const papers = [
    ...documentsIn(documents, projectId).map((d) => ({
      key: d.id, dated: d.dated,
      row: (
        <RecordRow
          key={d.id}
          {...documentPicture(d)}
          title={d.name}
          detail={[DOCUMENT_KIND_LABELS[d.kind], d.dated ? onDay(d.dated) : null].filter(Boolean).join(', ')}
          onPress={() => open(d.id)}
        />
      ),
    })),
    ...(page?.papers ?? []).map((paper) => ({
      key: paper.path, dated: paper.dated, row: <PaperRow key={paper.path} paper={paper} />,
    })),
  ].sort((a, b) => (b.dated ?? '').localeCompare(a.dated ?? ''));

  return {
    items: inIt,
    invoiceRows: (page?.invoices ?? []).map((one) => (
      <InvoiceRow key={one.id} invoice={one} onPress={() => setShown(one.id)} />
    )),
    paperRows: papers.map((one) => one.row),
    itemRow: (thing: Thing) => {
      const picture = itemPicture(thing);
      return (
        <RecordRow
          key={thing.id}
          picture={picture}
          url={urls[picture.path ?? '']}
          title={thing.name ?? 'Item'}
          detail={thing.room ?? 'Whole house'}
          onPress={() => navigation.navigate('ThingDetail', { thingId: thing.id })}
        />
      );
    },
    chooseItems: items.length > 0 ? () => setChoosing(true) : null,
    sheets: (
      <>
        <InvoiceSheet
          invoice={page?.invoices.find((one) => one.id === shown) ?? null}
          document={documents.find((d) => d.quoteId === shown && !!shown) ?? null}
          projectId={projectId}
          onClose={() => setShown(null)}
          onDocument={(documentId) => {
            setShown(null);
            open(documentId);
          }}
          onChanged={() => { void load(); }}
        />
        <LinkAssetsSheet
          visible={choosing}
          things={items}
          linkedIds={inIt.map((one) => one.id)}
          room={null}
          locations={locations}
          busy={saving}
          onSave={choose}
          onCancel={() => setChoosing(false)}
        />
      </>
    ),
  };
}
