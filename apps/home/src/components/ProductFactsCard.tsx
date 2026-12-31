import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Text } from '@snag/app-core/components/Text';

import { Group, Pill, Row, SectionTitle } from '@snag/app-core/components/Grouped';
import { Colors, Spacing, Typography } from '@snag/app-core/constants/theme';
import {
  describeCycle, monthsToDays, productOffers, type ProductFacts, type ProductLookup,
} from '@snag/supabase-queries';
import type { Thing } from '../types';

/**
 * What the maker's own website says about this model: the manual, the parts a
 * householder replaces, and how often it should be serviced.
 *
 * **Only what could be checked, and each with where it says so.** The label
 * reader used to suggest parts from the model's memory, and four scans of one
 * heat pump gave three different answers — two with part numbers that were not
 * this heat pump's. `lookup-product` searches instead, opens every page the
 * answer cites, and keeps a value only if the maker's own page states it for
 * this model. So every row here opens the page it came from. "Air cleaning filter" with no number is not an answer.
 *
 * **Drawn only once something was found** (the owner's decision). Most lookups
 * confirm nothing, and a card saying so on every appliance is not worth its
 * place. The search still starts itself when a label is read.
 *
 * Offers, never writes: a part is added to the thing's list with *Add*, the
 * interval opens *Schedule service* already set. The screen does the writes.
 */

interface Props {
  thing: Thing;
  lookup: ProductLookup | null;
  busy: boolean;
  onOpen: (url: string) => void;
  onAddPart: (part: ProductFacts['parts'][number]) => void;
  onService: (days: number) => void;
}

export default function ProductFactsCard({
  thing, lookup, busy, onOpen, onAddPart, onService,
}: Props) {
  const make = thing.make?.trim() ?? '';
  const model = thing.model?.trim() ?? '';
  if (!make || !model) return null;
  const title = `What ${make} says`;

  if (lookup?.status !== 'found' || !lookup.facts) return null;

  const facts = lookup.facts;
  const offers = productOffers(thing, facts);

  return (
    <View style={styles.block}>
      <SectionTitle title={title} />
      <Group>
        {facts.manual ? (
          <Row
            title="Manual"
            subtitle={facts.manual.source}
            onPress={() => onOpen(facts.manual!.url)}
            accessibilityLabel={`Open the manual on ${facts.manual.source}`}
          />
        ) : null}
        {facts.service ? (
          <Row
            title={`Serviced every ${describeCycle(monthsToDays(facts.service.months))}`}
            subtitle={`“${facts.service.quote}”, ${facts.service.source}`}
            onPress={() => onOpen(facts.service!.url)}
            accessibilityLabel={`Where ${make} says so, on ${facts.service.source}`}
            accessory={
              offers.service ? (
                <Pill
                  label="Schedule"
                  onPress={() => onService(offers.service!.days)}
                  disabled={busy}
                  accessibilityLabel={`Schedule a service every ${describeCycle(offers.service.days)}`}
                />
              ) : undefined
            }
          />
        ) : null}
        {facts.parts.map((part) => {
          const taken = offers.taken.includes(part);
          return (
            <Row
              key={part.code}
              title={part.item}
              subtitle={`${part.code}, ${taken ? 'on its list' : part.source}`}
              onPress={() => onOpen(part.url)}
              accessibilityLabel={`Where ${make} lists ${part.code}, on ${part.source}`}
              accessory={
                taken ? undefined : (
                  <Pill
                    label="Add"
                    onPress={() => onAddPart(part)}
                    disabled={busy}
                    accessibilityLabel={`Add ${part.item} ${part.code}`}
                  />
                )
              }
            />
          );
        })}
      </Group>
      {/* A fact the reader can check, which is the only kind of line this
          app allows under a section: every row opens where it says so. */}
      <Text style={styles.note}>
        {`Each one is written on ${make}'s own website for this model. Open one to see where.`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: Spacing.sm, marginTop: 20, paddingTop: 20, borderTopWidth: 1, borderTopColor: Colors.hairline },
  body: { paddingVertical: Spacing.md },
  pending: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.md,
  },
  caption: { flex: 1, fontSize: Typography.subhead, lineHeight: 20, color: Colors.textMuted },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.md,
  },
  note: {
    fontSize: Typography.footnote,
    lineHeight: 18,
    color: Colors.textMuted,
    paddingHorizontal: 4,
  },
});
