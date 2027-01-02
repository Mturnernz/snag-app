import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { documentName } from '@snag/supabase-queries';
import { PrimaryButton } from '@snag/app-core/components/Grouped';
import Sheet from '@snag/app-core/components/Sheet';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Typography } from '@snag/app-core/constants/theme';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { useToast } from '@snag/app-core/hooks/useToast';
import { showAlert } from '@snag/app-core/lib/alert';
import { openUrl } from '@snag/app-core/lib/openUrl';
import { projectUrl, renovations } from '@snag/integrations';

import { openFile } from '../lib/openFile';
import { onDay } from '../lib/record';
import { exactly, invoiceTitle } from '../lib/renovations';
import type { HouseDocument, ProjectQuote } from '../types';
import { LinkButton, OutlineButton, RecordRow } from './RecordParts';

/** One fact and its value, on a line. */
export function FactLine({ label, value, colour }: { label: string; value: string; colour?: string }) {
  return (
    <View style={styles.line}>
      <Text style={[styles.label, colour ? { color: colour } : null]}>{label}</Text>
      <Text style={[styles.value, colour ? { color: colour } : null]}>{value}</Text>
    </View>
  );
}

/** One invoice on a renovation: what it says, the paper, and whether it has been paid. */
export default function InvoiceSheet({ invoice, document, projectId, onClose, onDocument, onChanged }: {
  invoice: ProjectQuote | null;
  /** The document it was added as. One added in Snag Projects has none. */
  document: HouseDocument | null;
  projectId: string;
  onClose: () => void;
  onDocument: (documentId: string) => void;
  onChanged: () => void;
}) {
  const { showToast } = useToast();
  const { profile } = useHousehold();
  const [busy, setBusy] = useState(false);
  if (!invoice) return null;
  const { id } = invoice;
  const files = [...invoice.documentPaths, ...invoice.photoPaths];
  const owing = invoice.unpaid ?? 0;
  const some = owing > 0 && (invoice.paidTotal ?? 0) > 0;

  async function set(paid: boolean, undo = false) {
    if (busy) return;
    setBusy(true);
    try {
      await renovations.setPaid(id, paid);
      onClose();
      // Part of it may have been paid before, which *Undo* must leave as it was.
      showToast(paid ? 'Marked as paid' : 'Marked as not paid', undo
        ? { label: 'Undo', onPress: () => { void set(!paid); } } : undefined);
      onChanged();
    } catch (err) {
      showAlert("Couldn't change that", err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      visible
      title={invoiceTitle(invoice)}
      onClose={onClose}
      footer={owing > 0 ? <PrimaryButton label="Mark as paid" busy={busy} onPress={() => set(true, !some)} /> : undefined}
    >
      <View>
        <Text style={styles.figure}>{invoice.amountIncl === null ? 'No amount' : exactly(invoice.amountIncl)}</Text>
        {invoice.supplier && invoice.detail ? <Text style={styles.what}>{invoice.detail}</Text> : null}
      </View>
      <View>
        {invoice.invoiceNumber ? <FactLine label="Invoice number" value={invoice.invoiceNumber} /> : null}
        {invoice.dated ? <FactLine label="Date" value={onDay(invoice.dated)} /> : null}
        {invoice.dueOn ? <FactLine label="Due" value={onDay(invoice.dueOn)} /> : null}
        {invoice.amountIncl === null ? null : (
          <FactLine label="Status" value={owing <= 0 ? 'Paid' : some ? `${exactly(owing)} to pay` : 'To pay'} />
        )}
      </View>
      {document ? (
        <RecordRow title="View the invoice" onPress={() => onDocument(document.id)} />
      ) : files.length === 1 ? (
        <RecordRow title="View the invoice" onPress={() => { void openFile(files[0]); }} />
      ) : files.length > 1 ? (
        <View>
          {files.map((path, index) => (
            <RecordRow
              key={path}
              title={invoice.documentPaths.includes(path) ? documentName(path) : `Page ${index + 1}`}
              onPress={() => { void openFile(path); }}
            />
          ))}
        </View>
      ) : null}
      {owing <= 0 && invoice.amountIncl !== null ? (
        <OutlineButton label="Mark as not paid" full disabled={busy} onPress={() => { void set(false); }} />
      ) : null}
      {!document && profile.projectsEnabled ? (
        <LinkButton label="Change it in Snag Projects" onPress={() => openUrl(projectUrl(projectId))} />
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  figure: { fontSize: 32, lineHeight: 38, letterSpacing: -0.6, fontWeight: Typography.bold, color: Colors.textPrimary },
  what: { fontSize: 16, lineHeight: 22, color: Colors.textPrimary, marginTop: 2 },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, minHeight: 40 },
  label: { flexShrink: 1, fontSize: 16, lineHeight: 22, color: Colors.textPrimary },
  value: { flexShrink: 0, maxWidth: '65%', fontSize: 16, lineHeight: 22, fontWeight: Typography.semibold, color: Colors.textPrimary },
});
