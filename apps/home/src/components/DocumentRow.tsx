import React from 'react';

import { describeDocumentFor, documentName, formatExactDate, thingHeadline } from '@snag/supabase-queries';
import { Pill, Row } from '@snag/app-core/components/Grouped';
import Icon from '@snag/app-core/components/Icon';
import { Colors } from '@snag/app-core/constants/theme';

import { DOCUMENT_KIND_LABELS, type HouseDocument } from '../types';

/** One document in a list. `hideFor` on an item's own page, which already says it. */
export default function DocumentRow({ document, onPress, hideFor = false }: {
  document: HouseDocument; onPress: () => void; hideFor?: boolean;
}) {
  const ends = document.endsOn
    ? `${document.kind === 'insurance' ? 'renews' : 'until'} ${formatExactDate(document.endsOn)}`
    : formatExactDate(document.dated);
  const facts = [
    DOCUMENT_KIND_LABELS[document.kind],
    hideFor ? document.fromName : describeDocumentFor(document),
    ends,
  ].filter(Boolean).join(', ');
  return (
    <Row
      title={document.name}
      subtitle={facts}
      onPress={onPress}
      leading={(
        <Icon
          name={document.kind === 'receipt' ? 'receipt' : document.kind === 'note' ? 'notes' : 'document'}
          size="md"
          color={Colors.textSecondary}
        />
      )}
    />
  );
}

/** A file on an item with no details of its own yet. */
export function LooseFileRow({ path, thing, onOpen, onDetails, trailing }: {
  path: string;
  thing: Parameters<typeof thingHeadline>[0] | null;
  onOpen: () => void;
  onDetails: () => void;
  trailing?: React.ReactNode;
}) {
  const name = documentName(path);
  return (
    <Row
      title={name}
      subtitle={thing ? thingHeadline(thing) : null}
      accessibilityLabel={`Open ${name}`}
      onPress={onOpen}
      leading={<Icon name="document" size="md" color={Colors.textSecondary} />}
      accessory={(
        <>
          <Pill label="Add details" accessibilityLabel={`Add details to ${name}`} onPress={onDetails} />
          {trailing}
        </>
      )}
    />
  );
}
