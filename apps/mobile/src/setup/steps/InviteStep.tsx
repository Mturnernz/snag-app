import React, { useEffect, useState } from 'react';
import { Text } from '../../components/Text';

import SetupShell, { setupStyles } from '../SetupShell';
import InviteEmailBox from '../../components/InviteEmailBox';
import InviteLinkPanel from '../../components/InviteLinkPanel';
import { showAlert } from '../../lib/alert';
import { useToast } from '../../hooks/useToast';
import { getHouseholdInvitations, inviteToHousehold } from '../../lib/supabase';
import { Invitation } from '../../types';
import { SETUP_STEPS } from '../steps';
import type { StepProps } from '../types';

const CHANGE_LATER = SETUP_STEPS.find((step) => step.id === 'invite')?.changeLater;

/**
 * *Bring someone in* — the phone's "Add a family member", for whoever shares
 * the house, the ute or the boat. A new one starts with only the person who
 * added it, so this is where the others are suggested: by link, code or address.
 *
 * Offered only to somebody alone in the house (see `steps.ts`), and put off
 * with *Set up later*, because the other person may be asleep or across town
 * and a setup that insisted would be a setup people abandoned. It is the
 * Household screen's own panel: the link through the phone's share sheet, a
 * QR code for the same kitchen, and the live code reused rather than a second
 * one minted over it.
 *
 * **Nothing is sent, and nothing here says it was.** The share sheet is the
 * phone's and the words go wherever the person chooses.
 */
export default function InviteStep({ ctx, progress, onBack, onNext }: StepProps) {
  const { showToast } = useToast();
  const [asked, setAsked] = useState(false);
  const [link, setLink] = useState<Invitation | null>(null);
  const household = ctx.household;

  useEffect(() => {
    if (!household) return;
    let live = true;
    getHouseholdInvitations(household.id)
      .then((all) => { if (live) setLink(all.find((i) => !!i.token) ?? null); })
      .catch((err) => console.error('Failed to read the invite link:', err));
    return () => { live = false; };
  }, [household]);

  async function invite(address: string): Promise<boolean> {
    if (!household) return false;
    try {
      await inviteToHousehold(household.id, address);
      setAsked(true);
      showToast('Invitation waiting — tell them to look on Snag');
      return true;
    } catch (err: any) {
      showAlert("Couldn't invite them", err?.message ?? 'Please try again.');
      return false;
    }
  }

  return (
    <SetupShell
      progress={progress}
      onBack={onBack}
      icon="people-outline"
      title="Bring someone in"
      body={`Only you can see ${household?.name ?? 'it'} so far. Share a link with whoever else uses it — it's good for a day, and they choose whether to join.`}
      // Set up later until there is a link to show for it: two controls with
      // one outcome is a choice that isn't one.
      secondary={{ label: link || asked ? 'Continue' : 'Set up later', onPress: onNext }}
    >
      {household ? (
        <>
          <InviteLinkPanel
            householdId={household.id}
            placeName={household.name}
            link={link}
            onLink={setLink}
          />
          <InviteEmailBox placeName={household.name} onInvite={invite} />
        </>
      ) : null}
      {CHANGE_LATER ? (
        <Text style={setupStyles.hint}>You can do this any time from {CHANGE_LATER}.</Text>
      ) : null}
    </SetupShell>
  );
}
