import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp, NativeStackScreenProps } from '@react-navigation/native-stack';

import EmptyState from '@snag/app-core/components/EmptyState';
import { Colors } from '@snag/app-core/constants/theme';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { useToast } from '@snag/app-core/hooks/useToast';
import { copyToClipboard } from '@snag/app-core/lib/clipboard';

import AddFinishSheet from '../components/AddFinishSheet';
import { CodePanel } from '../components/ItemView';
import PicturePage from '../components/PicturePage';
import { AddFoot, iconPicture, LinkButton, RecordRow, Section } from '../components/RecordParts';
import { useAdd } from '../hooks/useAdd';
import { usePlace } from '../hooks/usePlace';
import {
  fieldWords, finishesOf, finishOf, finishPicture, FINISH_HEADINGS, isFinish, placeOf, surfacesOf,
} from '../lib/finishes';
import { itemsOf, roomPicture } from '../lib/record';
import type { RootStackParamList } from '../types';

/** One paint or tile: its code to copy, and every room it is in. */
export default function FinishScreen({ route }: NativeStackScreenProps<RootStackParamList, 'Finish'>) {
  const { thingId } = route.params;
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { locations } = useHousehold();
  const { showToast } = useToast();
  const { things, urls, failed, reload } = usePlace(navigation, { cover: isFinish });
  const [again, setAgain] = useState(false);
  /** The records this page was showing, so deleting the one it was opened by leaves it on the rest. */
  const [shown, setShown] = useState<string[]>([thingId]);
  const finishes = useMemo(() => finishesOf(itemsOf(things ?? [])), [things]);
  const finish = shown.map((id) => finishOf(finishes, id)).find(Boolean) ?? null;
  // One finish in several rooms is several records, and a note says which.
  const adding = useAdd({ things, item: finish?.records.length === 1 ? finish.records[0] : null, onAdded: reload });
  const ids = finish?.records.map((one) => one.id).join() ?? '';
  useEffect(() => { if (ids) setShown(ids.split(',')); }, [ids]);
  const picture = finish ? finishPicture(finish) : iconPicture('paint');

  async function copy(label: string, value: string) {
    showToast((await copyToClipboard(value)) ? `${label} copied` : value);
  }

  return (
    <>
      <PicturePage
        picture={picture}
        url={urls[picture.path ?? '']}
        title={finish?.name ?? 'Finish'}
        detail={finish && finish.name !== finish.type ? FINISH_HEADINGS[finish.type] : null}
        footer={finish ? <AddFoot onPress={adding.menu} /> : null}
      >
        {things === null && !failed ? (
          <ActivityIndicator color={Colors.primary} style={styles.waiting} />
        ) : !finish ? (
          <EmptyState
            icon="alert-circle-outline"
            title={things === null ? "Couldn't load this page" : 'No longer recorded'}
            message={things === null ? 'Check your connection. Nothing has been lost.' : 'It may have been deleted.'}
            actionLabel={things === null ? 'Try again' : 'Back'}
            onAction={things === null ? reload : () => navigation.goBack()}
          />
        ) : (
          <>
            <CodePanel
              thing={{ ...finish.records[0], make: finish.make, model: finish.code, room: null }}
              words={fieldWords(finish.records[0].kind)}
              onCopy={copy}
            />
            <Section title="Where it went" first>
              {finish.records.map((one) => (
                <RecordRow
                  key={one.id}
                  picture={one.room ? { ...roomPicture(one.room, things ?? []), path: null } : iconPicture('house')}
                  title={placeOf(one)}
                  detail={[surfacesOf(one), one.spec.leftOver ? `${one.spec.leftOver} left` : ''].filter(Boolean).join(', ')}
                  onPress={() => navigation.navigate('ThingDetail', { thingId: one.id })}
                />
              ))}
              <LinkButton label="Add another room" onPress={() => setAgain(true)} />
            </Section>
          </>
        )}
      </PicturePage>
      {adding.sheets}
      <AddFinishSheet
        visible={again}
        finish={finish}
        locations={locations}
        onAdd={adding.addFinish}
        onClose={() => setAgain(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({ waiting: { marginTop: 48 } });
