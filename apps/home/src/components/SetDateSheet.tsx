import React, { useEffect, useState } from 'react';

import { parseLooseDate } from '@snag/supabase-queries';
import DateField from '@snag/app-core/components/DateField';
import { PrimaryButton } from '@snag/app-core/components/Grouped';
import Sheet from '@snag/app-core/components/Sheet';

import { moveDate } from '../lib/dates';
import type { Snag } from '../types';
import { useWrite } from './VehicleSheets';

/** When something is next due, for one that has no day yet. */
export default function SetDateSheet({ job, title, onClose, onSaved }: {
  /** The one being given a day, or null while closed. */
  job: Snag | null;
  title: string;
  onClose: () => void;
  onSaved: (job: Snag) => void;
}) {
  const visible = job !== null;
  const [when, setWhen] = useState('');
  const { busy, setProblem, write, said } = useWrite(visible);
  useEffect(() => { if (visible) setWhen(''); }, [visible]);
  function save() {
    const day = parseLooseDate(when.trim());
    if (!day) return setProblem('Enter the date, such as 14/12/2027.');
    return write(async () => onSaved(await moveDate(job!, day)));
  }
  return (
    <Sheet
      visible={visible}
      title="Set date"
      subtitle={title}
      onClose={onClose}
      footer={<PrimaryButton label="Save" busy={busy} onPress={save} />}
    >
      {said}
      <DateField label="Next due" value={when} onChangeValue={setWhen} />
    </Sheet>
  );
}
