import React, { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { looseEnds } from '@snag/supabase-queries';

import AccountScreen from '@snag/app-core/screens/AccountScreen';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { getAllProjects, getSnags } from '@snag/app-core/lib/supabase';
import type { RootStackParamList } from '../types';

/** The You tab: the shared account screen, and what this app knows is half-finished. */
export default function ProfileScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { profile, properties } = useHousehold();

  const loadEnds = useCallback(async () => {
    // With projects off, neither the renovations nor the jobs filed against
    // one are asked for: a loose end has to name one obvious next action, and
    // "record what the laundry left behind" is not one when the page holding
    // that laundry has been put away.
    const [projects, snags] = await Promise.all([
      profile.projectsEnabled ? getAllProjects() : Promise.resolve([]),
      getSnags({ excludeProjectSnags: !profile.projectsEnabled }),
    ]);
    return looseEnds({ projects, snags, properties });
  }, [properties, profile.projectsEnabled]);

  return (
    <AccountScreen
      loadEnds={loadEnds}
      onOpenEnd={(end) => {
        if (end.projectId) navigation.navigate('ProjectDetail', { projectId: end.projectId });
        else if (end.snagId) navigation.navigate('SnagDetail', { snagId: end.snagId });
      }}
    />
  );
}
