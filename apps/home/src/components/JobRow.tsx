import React from 'react';

import { snagHeadline } from '@snag/supabase-queries';

import { useVehicles } from '../hooks/useVehicles';
import { jobLine, jobPicture } from '../lib/jobs';
import type { Snag } from '../types';
import { RecordRow, Tick } from './RecordParts';

/** A job in a list: its picture, its words, what is going on with it, and the tick that finishes it. */
export default function JobRow({ job, urls, onPress, onDone, ...line }: {
  job: Snag;
  urls: Record<string, string>;
  onPress: () => void;
  onDone: () => void;
  room?: boolean;
  about?: boolean;
  news?: string | null;
}) {
  const { vehicles } = useVehicles();
  const title = snagHeadline(job);
  const detail = jobLine(job, line);
  return (
    <RecordRow
      picture={jobPicture(job, vehicles)}
      url={urls[job.photoPaths[0] ?? '']}
      title={title}
      detail={detail}
      accessibilityLabel={[title, detail].filter(Boolean).join(', ')}
      onPress={onPress}
      accessory={<Tick onPress={onDone} accessibilityLabel={`Mark ${title} done`} />}
    />
  );
}
