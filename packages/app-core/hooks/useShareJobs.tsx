import React, { useRef, useState } from 'react';
import { Linking, Platform } from 'react-native';

import {
  exportDateStamp, exportFileName, quoteBrief, snagExportPhotos, snagQuoteTable,
} from '@snag/supabase-queries';

import ShareJobsSheet, { type ShareNotes } from '../components/ShareJobsSheet';
import { showAlert } from '../lib/alert';
import { saveFile } from '../lib/download';
import { loadExportFile } from '../lib/loadExportFile';
import { canShareFiles, shareFile } from '../lib/share';
import { getComments, getFileUrls } from '../lib/supabase';
import type { Property, Snag } from '../types';
import { useToast } from './useToast';

const reason = (err: unknown, otherwise: string) => (err instanceof Error && err.message ? err.message : otherwise);

/**
 * Jobs, as a PDF for somebody to quote on. One hook for both apps that list
 * jobs, so what a stranger is sent is decided once: no name, no street.
 *
 * `open` starts making the file; `sheet` goes beside the page's other sheets.
 */
export function useShareJobs({ jobs, place, onSent }: {
  jobs: Snag[];
  /** Only its suburb and town are ever written down. */
  place: Pick<Property, 'suburb' | 'town'> | null;
  /** Shared or saved: the jobs have gone where they were going. */
  onSent: () => void;
}) {
  const { showToast } = useToast();
  const [visible, setVisible] = useState(false);
  const [notes, setNotes] = useState<ShareNotes>('out');
  const [state, setState] = useState<'preparing' | 'ready' | 'failed'>('preparing');
  const [error, setError] = useState<string | null>(null);
  const [pdf, setPdf] = useState<{ bytes: Uint8Array; fileName: string; photoCount: number } | null>(null);
  const [busy, setBusy] = useState(false);
  /** Bumped per build, so a slower build for the other notes answer cannot land last. */
  const seq = useRef(0);

  /**
   * Made as the sheet opens; see ShareJobsSheet for why not on the press. Notes
   * are read one job at a time, never in parallel: the pool is ten connections.
   */
  async function prepare(withNotes: ShareNotes) {
    const mine = ++seq.current;
    setState('preparing');
    setError(null);
    setPdf(null);
    try {
      const stamp = exportDateStamp();
      const where = [place?.suburb, place?.town].filter(Boolean).join(', ') || null;
      let said: Record<string, string[]> | undefined;
      if (withNotes === 'in') {
        said = {};
        for (const job of jobs) {
          said[job.id] = await getComments(job.id).then((all) => all.map((c) => c.body), () => []);
        }
      }
      const table = snagQuoteTable(jobs, { where, stamp, notes: said });
      const { loadExportImages, renderPdf } = await loadExportFile();
      const images = await loadExportImages(snagExportPhotos(jobs), getFileUrls);
      const brief = quoteBrief({ where, stamp, rowCount: jobs.length, photoCount: images.length });
      const bytes = renderPdf(table, images, brief);
      if (mine !== seq.current) return;
      setPdf({ bytes, fileName: exportFileName(table.name, stamp, 'pdf'), photoCount: images.length });
      setState('ready');
    } catch (err: unknown) {
      if (mine !== seq.current) return;
      const why = reason(err, '');
      setError(why ? `Couldn't make the PDF: ${why}` : "Couldn't make the PDF.");
      setState('failed');
    }
  }

  function open() {
    if (jobs.length === 0) return;
    setNotes('out');
    setVisible(true);
    void prepare('out');
  }

  function close() {
    seq.current += 1;
    setVisible(false);
  }

  function sent(words: string) {
    close();
    onSent();
    showToast(words);
  }

  /** One press at a time, with a refusal said. */
  async function act(title: string, otherwise: string, work: (file: NonNullable<typeof pdf>) => Promise<void>) {
    if (!pdf) return;
    setBusy(true);
    try {
      await work(pdf);
    } catch (err: unknown) {
      showAlert(title, reason(err, otherwise));
    } finally {
      setBusy(false);
    }
  }

  const share = () => act("Couldn't share that", 'Try Download PDF instead.', async (file) => {
    const title = `${jobs.length} ${jobs.length === 1 ? 'job' : 'jobs'} to quote`;
    const outcome = await shareFile(file.bytes, file.fileName, 'application/pdf', title);
    if (outcome === 'shared') sent('Shared');
    else if (outcome === 'saved') sent(`${file.fileName} downloaded`);
    else if (outcome === 'failed') showAlert("Couldn't share that", 'Try Download PDF instead.');
  });

  const download = () => act("Couldn't save that", 'Please try again.', async (file) => {
    const { path } = await saveFile(file.fileName, file.bytes, 'application/pdf');
    sent(path ? `Saved to ${file.fileName}` : `${file.fileName} downloaded`);
  });

  /**
   * A browser cannot attach a file to a `mailto:` link, so this downloads the
   * PDF and opens a new message, and the toast says to attach it, rather than
   * an email that arrives with nothing in it.
   */
  const email = () => act("Couldn't open an email", 'Download the PDF and attach it yourself.', async (file) => {
    await saveFile(file.fileName, file.bytes, 'application/pdf');
    const subject = encodeURIComponent(jobs.length === 1 ? 'A job to quote' : 'Jobs to quote');
    const body = encodeURIComponent(
      'Hi — could you quote for the jobs in the attached PDF? Each one has a reference to quote against.',
    );
    const mailto = `mailto:?subject=${subject}&body=${body}`;
    // A mail link hands over to the mail app rather than navigating away.
    if (Platform.OS === 'web') window.location.href = mailto;
    else await Linking.openURL(mailto);
    sent(`${file.fileName} downloaded — attach it to the email`);
  });

  const sheet = (
    <ShareJobsSheet
      visible={visible}
      jobCount={jobs.length}
      photoCount={pdf ? pdf.photoCount : null}
      notes={notes}
      onNotes={(next) => {
        setNotes(next);
        void prepare(next);
      }}
      state={state}
      error={error}
      canShare={canShareFiles()}
      busy={busy}
      onShare={share}
      onDownload={download}
      onEmail={email}
      onClose={close}
    />
  );

  return { open, visible, sheet };
}
