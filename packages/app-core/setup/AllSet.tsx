import React, { useState } from 'react';

import SetupShell from './SetupShell';
import { takePhoto } from '../lib/photoUpload';
import { appConfig, type AppConfig } from '../config';
import { firstName } from './types';

interface Props {
  name: string | null | undefined;
  /** The run was for a boat or car with a page of its own. */
  vehicle?: boolean;
  /** Into the app, holding the photograph to file if one was taken. */
  onFinish: (firstPhoto: string | null, action?: string | null) => void;
}

/**
 * *You're all set* — and then the one thing the app is for.
 *
 * The phone ends on a welcome and a swipe; this ends on a camera, because the
 * first thing worth doing in Snag is photographing something that needs doing,
 * and the moment somebody has just finished setting up is the moment they are
 * most likely to have one in mind.
 *
 * **The camera opens from this press, not from the list.** A browser only
 * opens it from inside a tap, and by the time the list has mounted the tap is
 * over — so the photo is taken here and handed on, and the list files it
 * through the shutter's own path (`fileCapturedPhoto`), capture sheet and all.
 * A camera closed without a photo is simply the list.
 */
export default function AllSet({ name, vehicle, onFinish }: Props) {
  const [busy, setBusy] = useState(false);
  const first = firstName(name);

  const allSet: AppConfig['allSet'] = (vehicle && appConfig().vehicleAllSet) || appConfig().allSet;

  async function handlePrimary() {
    if (!allSet.primary.camera) {
      onFinish(null, allSet.primary.action ?? null);
      return;
    }
    setBusy(true);
    try {
      onFinish(await takePhoto());
    } catch (err) {
      console.error('The camera did not open:', err);
      onFinish(null);
    }
  }

  return (
    <SetupShell
      icon="checkmark-circle-outline"
      title={first ? `You're all set, ${first}` : "You're all set"}
      body={allSet.body}
      primary={{ label: allSet.primary.label, onPress: handlePrimary, loading: busy }}
      secondary={allSet.secondary
        ? { label: allSet.secondary, onPress: () => onFinish(null), disabled: busy }
        : undefined}
    />
  );
}
