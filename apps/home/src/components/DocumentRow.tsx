import React from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { describeDocumentFor, documentName, formatExactDate, isToSort, thingHeadline } from '@snag/supabase-queries';
import Icon, { type IconName } from '@snag/app-core/components/Icon';
import { Text } from '@snag/app-core/components/Text';
import { Colors, MIN_TOUCH_TARGET, Typography } from '@snag/app-core/constants/theme';

import { openFile } from '../lib/openFile';
import { documentTag, papersOf } from '../lib/record';
import { DOCUMENT_KIND_LABELS, type DocumentKind, type HouseDocument, type Thing } from '../types';
import PaperThumb from './PaperThumb';
import { iconPicture, OutlineButton, RecordRow } from './RecordParts';

export const documentIcon = (kind: DocumentKind): IconName => (
  kind === 'receipt' ? 'receipt' : kind === 'note' ? 'edit' : 'document'
);

/** What stands at the start of a document's row: its first page, or an icon for a note with no pages. */
export const documentPicture = (document: HouseDocument) => {
  const [photo] = document.photoPaths;
  const [pdf] = document.documentPaths;
  const icon = documentIcon(document.kind);
  return photo || pdf ? { lead: <PaperThumb photo={photo} pdf={pdf} icon={icon} /> } : { picture: iconPicture(icon) };
};

/** One document in a list. `hideFor` on the page of what it is for, which already says so. */
export function DocumentRecordRow({ document, onPress, hideFor = false, accessory }: {
  document: HouseDocument; onPress: () => void; hideFor?: boolean; accessory?: React.ReactNode;
}) {
  // Its own date always, because that is what the list is in order of.
  const ends = document.endsOn
    ? `${document.kind === 'insurance' ? 'renews' : 'until'} ${formatExactDate(document.endsOn)}` : null;
  const about = describeDocumentFor(document);
  const detail = [
    hideFor ? DOCUMENT_KIND_LABELS[document.kind] : null,
    hideFor ? document.fromName : about || 'No room or item chosen',
    formatExactDate(document.dated),
    ends,
  ].filter(Boolean).join(', ');
  return (
    <RecordRow
      {...documentPicture(document)}
      title={document.name}
      detail={detail}
      onPress={onPress}
      accessory={accessory}
    />
  );
}

/** One in the list of every document: what it is and its date, and the room or item it is for in a pill. */
export function ListedDocumentRow({ document, about, onPress, onSort }: {
  document: HouseDocument;
  /** The boat, car or caravan the whole list is about, which no row says again. */
  about?: string;
  onPress: () => void;
  onSort: () => void;
}) {
  const tag = documentTag(document, about);
  const ends = document.endsOn
    ? `${document.kind === 'insurance' ? 'renews' : 'until'} ${formatExactDate(document.endsOn)}` : null;
  return (
    <RecordRow
      {...documentPicture(document)}
      title={document.name}
      detail={[DOCUMENT_KIND_LABELS[document.kind], formatExactDate(document.dated), ends].filter(Boolean).join(', ')}
      accessibilityLabel={tag ? `${document.name}, for ${describeDocumentFor(document)}` : document.name}
      onPress={onPress}
      tag={tag}
      accessory={isToSort(document) ? (
        <OutlineButton label="Sort" accessibilityLabel={`Sort ${document.name}`} onPress={onSort} />
      ) : undefined}
    />
  );
}

/**
 * An item's documents, under its row: each opens. A file with no details of its
 * own yet is one too, and opens as the file. Draws nothing when there are none.
 */
export function ItemPapers({ thing, documents, onOpen, style }: {
  thing: Thing;
  documents: HouseDocument[];
  onOpen: (document: HouseDocument) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const rows = [
    ...papersOf(thing, documents).map((d) => ({
      key: d.id, name: d.name, icon: documentIcon(d.kind), press: () => onOpen(d),
      detail: [DOCUMENT_KIND_LABELS[d.kind], formatExactDate(d.dated)].filter(Boolean).join(', '),
    })),
    ...thing.documentPaths.map((path) => ({
      key: path, name: documentName(path), icon: 'document' as IconName, press: () => { void openFile(path); },
      detail: '',
    })),
  ];
  if (rows.length === 0) return null;
  return (
    <View style={[styles.papers, style]}>
      {rows.map(({ key, name, icon, detail, press }) => (
        <Pressable
          key={key}
          onPress={press}
          style={styles.paper}
          accessibilityRole="button"
          accessibilityLabel={[name, detail].filter(Boolean).join(', ')}
        >
          <Icon name={icon} size={18} color={Colors.textMuted} />
          <View style={styles.words}>
            <Text style={styles.name} numberOfLines={2}>{name}</Text>
            {detail ? <Text style={styles.detail} numberOfLines={2}>{detail}</Text> : null}
          </View>
        </Pressable>
      ))}
    </View>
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
      lead={<PaperThumb pdf={path} icon="document" />}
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

const styles = StyleSheet.create({
  // The line down the side says whose they are.
  papers: { borderLeftWidth: 1, borderLeftColor: Colors.hairline, paddingLeft: 12, marginBottom: 6 },
  paper: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: MIN_TOUCH_TARGET, paddingVertical: 4 },
  words: { flex: 1, minWidth: 0 },
  name: { fontSize: 15, lineHeight: 20, fontWeight: Typography.medium, color: Colors.textPrimary },
  detail: { fontSize: 14, lineHeight: 19, color: Colors.textMuted },
});
