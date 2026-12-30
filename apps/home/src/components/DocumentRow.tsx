import React from 'react';

import { describeDocumentFor, documentName, formatExactDate, thingHeadline } from '@snag/supabase-queries';
import type { IconName } from '@snag/app-core/components/Icon';

import { DOCUMENT_KIND_LABELS, type DocumentKind, type HouseDocument } from '../types';
import { iconPicture, OutlineButton, RecordRow } from './RecordParts';

export const documentIcon = (kind: DocumentKind): IconName => (
  kind === 'receipt' ? 'receipt' : kind === 'note' ? 'edit' : 'document'
);

/** One document in a list. `hideFor` on the page of what it is for, which already says so. */
export function DocumentRecordRow({ document, onPress, hideFor = false, accessory }: {
  document: HouseDocument; onPress: () => void; hideFor?: boolean; accessory?: React.ReactNode;
}) {
  const ends = document.endsOn
    ? `${document.kind === 'insurance' ? 'renews' : 'until'} ${formatExactDate(document.endsOn)}`
    : formatExactDate(document.dated);
  const about = describeDocumentFor(document);
  const detail = [
    hideFor ? DOCUMENT_KIND_LABELS[document.kind] : null,
    hideFor ? document.fromName : about || 'No room or item chosen',
    ends,
  ].filter(Boolean).join(', ');
  return (
    <RecordRow
      picture={iconPicture(documentIcon(document.kind))}
      title={document.name}
      detail={detail}
      onPress={onPress}
      accessory={accessory}
    />
  );
}

/** A file kept on an item with no details of its own yet. */
export function LooseFileRow({ path, thing, onOpen, onDetails, trailing }: {
  path: string;
  thing: Parameters<typeof thingHeadline>[0] | null;
  onOpen: () => void;
  onDetails: () => void;
  trailing?: React.ReactNode;
}) {
  const name = documentName(path);
  return (
    <RecordRow
      picture={iconPicture('document')}
      title={name}
      detail={thing ? thingHeadline(thing) : null}
      accessibilityLabel={`Open ${name}`}
      onPress={onOpen}
      accessory={(
        <>
          <OutlineButton label="Add details" accessibilityLabel={`Add details to ${name}`} onPress={onDetails} />
          {trailing}
        </>
      )}
    />
  );
}
