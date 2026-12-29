import React, { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { looseEnds } from '@snag/supabase-queries';

import AccountScreen from '@snag/app-core/screens/AccountScreen';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { getSnags } from '@snag/app-core/lib/supabase';
import type { RootStackParamList } from '../types';

/** The You tab: the shared account screen, and what this app knows is half-finished. */
export default function ProfileScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { properties } = useHousehold();

  const loadEnds = useCallback(async () => (
    looseEnds({ projects: [], snags: await getSnags({ kind: 'issue' }), properties })
  ), [properties]);

  return (
    <AccountScreen
      loadEnds={loadEnds}
      onOpenEnd={(end) => {
        if (end.snagId) navigation.navigate('SnagDetail', { snagId: end.snagId });
      }}
    />
  );
}
