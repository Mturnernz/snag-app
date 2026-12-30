import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';

import type { IconName } from '@snag/app-core/components/Icon';
import Icon from '@snag/app-core/components/Icon';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Typography } from '@snag/app-core/constants/theme';

import { pdfPreview, type PdfPreview } from '../lib/pdfPreview';

/** The most room a page gets: a letter stands up in it, a drawing lies across it. */
const ROOM = { width: 330, height: 316 };

/** A PDF's first page. The icon stands in for one that will not draw. */
export default function PdfPaper({ path, icon }: { path: string; icon: IconName }) {
  const [page, setPage] = useState<PdfPreview | null | undefined>(undefined);
  useEffect(() => {
    let here = true;
    setPage(undefined);
    void pdfPreview(path).then((next) => { if (here) setPage(next); });
    return () => { here = false; };
  }, [path]);

  if (page) {
    const scale = Math.min(ROOM.width / page.width, ROOM.height / page.height);
    return (
      <View style={[styles.paper, { width: page.width * scale, height: page.height * scale }]}>
        <Image source={{ uri: page.uri }} style={styles.page} accessibilityLabel="Page 1" />
        <View style={styles.open}>
          <Text style={styles.openWords}>{page.pages > 1 ? `Open all ${page.pages} pages` : 'Open the PDF'}</Text>
        </View>
      </View>
    );
  }
  return (
    <View style={[styles.paper, styles.blank]}>
      {page === undefined
        ? <ActivityIndicator color={Colors.primary} />
        : <Icon name={icon} size={40} color={Colors.textPrimary} />}
      <Text style={styles.openWords}>Open the PDF</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  paper: { marginBottom: 40, borderRadius: 4, backgroundColor: Colors.white, overflow: 'hidden' },
  page: { width: '100%', height: '100%' },
  blank: { width: 223, height: ROOM.height, alignItems: 'center', justifyContent: 'center', gap: 12 },
  open: {
    position: 'absolute', bottom: 12, alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 7,
    borderRadius: 16, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border,
  },
  openWords: { fontSize: 15, lineHeight: 20, fontWeight: Typography.semibold, color: Colors.textPrimary },
});
