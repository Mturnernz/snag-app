import React, { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';

import { documentName } from '@snag/supabase-queries';
import { Group, Row } from '@snag/app-core/components/Grouped';
import Sheet from '@snag/app-core/components/Sheet';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Typography } from '@snag/app-core/constants/theme';
import { canShareFiles, shareFile } from '@snag/app-core/lib/share';
import { getFileUrl } from '@snag/app-core/lib/supabase';

import type { HouseDocument } from '../types';

interface Ready { path: string; name: string; type: string; bytes: Uint8Array | null; failed: boolean }

/**
 * Hands a document's files over: to the phone's share sheet, or as a download
 * where a browser has none.
 *
 * The files are fetched as this opens, not on the press. A browser lets a page
 * share only inside a tap, and a download outlasts one.
 */
export default function ShareDocumentSheet({ visible, document, onClose }: {
  visible: boolean; document: HouseDocument; onClose: () => void;
}) {
  const [files, setFiles] = useState<Ready[]>([]);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return undefined;
    let live = true;
    const list: Ready[] = [
      ...document.photoPaths.map((path, i) => ({
        path, type: 'image/jpeg', bytes: null, failed: false,
        name: document.photoPaths.length > 1 ? `${document.name}, page ${i + 1}.jpg` : `${document.name}.jpg`,
      })),
      ...document.documentPaths.map((path) => ({
        path, type: 'application/pdf', bytes: null, failed: false, name: documentName(path),
      })),
    ];
    setFiles(list);
    setProblem(null);
    void (async () => {
      for (const one of list) {
        let bytes: Uint8Array | null = null;
        try {
          const url = await getFileUrl(one.path);
          const reply = url ? await fetch(url) : null;
          if (reply?.ok) bytes = new Uint8Array(await reply.arrayBuffer());
        } catch {
          bytes = null;
        }
        if (!live) return;
        setFiles((now) => now.map((f) => (f.path === one.path ? { ...f, bytes, failed: !bytes } : f)));
      }
    })();
    return () => { live = false; };
  }, [visible, document]);

  const verb = canShareFiles() ? 'Share' : 'Download';
  return (
    <Sheet visible={visible} title={verb} subtitle={document.name} onClose={onClose} closeLabel="Done">
      {problem ? <Text style={styles.problem}>{problem}</Text> : null}
      <Group>
        {files.map((file) => (
          <Row
            key={file.path}
            title={file.name}
            subtitle={file.failed ? "Couldn't get this file" : file.bytes ? null : 'Getting the file'}
            accessibilityLabel={`${verb} ${file.name}`}
            onPress={file.bytes ? async () => {
              const outcome = await shareFile(file.bytes!, file.name, file.type, document.name);
              if (outcome === 'failed') setProblem("That file couldn't be shared.");
            } : undefined}
          />
        ))}
      </Group>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  problem: { fontSize: Typography.subhead, color: Colors.danger },
});
