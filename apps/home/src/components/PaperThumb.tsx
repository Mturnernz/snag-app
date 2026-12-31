import React, { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import Icon, { type IconName } from '@snag/app-core/components/Icon';
import SignedImage from '@snag/app-core/components/SignedImage';
import { Colors } from '@snag/app-core/constants/theme';
import { getFileUrl } from '@snag/app-core/lib/supabase';

import { useOnScreen } from '../hooks/useOnScreen';
import { pdfThumb, type PdfThumb } from '../lib/pdfPreview';

const WIDTH = 62;
const HEIGHT = 80;

/**
 * A document's first page at the start of its row, so it can be told from the
 * others by its look. Its icon until the page is there, and for one that will
 * not draw. A letter shows its top; a drawing lies across, whole.
 *
 * Nothing is fetched until the row is on screen.
 */
export default function PaperThumb({ photo, pdf, icon }: {
  /** Where its first page is kept: a photo of it, or a PDF. */
  photo?: string; pdf?: string; icon: IconName;
}) {
  const box = useRef<View>(null);
  const { seen, now } = useOnScreen(box);
  const [url, setUrl] = useState<string | null>(null);
  const [page, setPage] = useState<PdfThumb | null>(null);

  useEffect(() => {
    setUrl(null);
    setPage(null);
  }, [photo, pdf]);

  const drawn = !!url || !!page;
  useEffect(() => {
    if (!seen || drawn) return undefined;
    let here = true;
    if (photo) void getFileUrl(photo).then((next) => { if (here) setUrl(next); }, () => undefined);
    else if (pdf) void pdfThumb(pdf, now).then((next) => { if (here) setPage(next); });
    return () => { here = false; };
  }, [seen, drawn, photo, pdf, now]);

  return (
    <View ref={box} style={styles.box}>
      {url ? (
        <SignedImage uri={url} style={styles.photo} resizeMode="cover" />
      ) : page ? (
        <View style={[styles.sheet, { height: Math.min(HEIGHT, WIDTH * page.ratio) }]}>
          <Image source={{ uri: page.uri }} style={{ width: '100%', height: WIDTH * page.ratio }} />
          <View style={styles.edge} />
        </View>
      ) : (
        <View style={[styles.photo, styles.blank]}><Icon name={icon} size={24} color={Colors.textPrimary} /></View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: WIDTH, height: HEIGHT, justifyContent: 'center' },
  photo: { width: WIDTH, height: HEIGHT, borderRadius: 6 },
  blank: { backgroundColor: '#E6EBED', alignItems: 'center', justifyContent: 'center' },
  sheet: { width: WIDTH, borderRadius: 6, overflow: 'hidden', backgroundColor: Colors.white },
  // White paper on a white page has no edge of its own.
  edge: { ...StyleSheet.absoluteFillObject, borderRadius: 6, borderWidth: 1, borderColor: 'rgba(23, 25, 27, 0.18)' },
});
