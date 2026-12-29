import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import Dock, { DockProvider } from '@snag/app-core/navigation/Dock';
import { MainTabParamList, RootStackParamList } from '../types';
import SnagListScreen from '../screens/SnagListScreen';
import ProfileScreen from '../screens/ProfileScreen';
import SnagDetailScreen from '../screens/SnagDetailScreen';
import HouseholdScreen from '@snag/app-core/screens/HouseholdScreen';
import HistoryScreen from '../screens/HistoryScreen';

const Tab = createBottomTabNavigator<MainTabParamList>();
const Stack = createNativeStackNavigator<RootStackParamList>();

function MainTabs() {
  // Bone & Glass: the tab bar is a floating glass dock with the capture +
  // beside it (`Dock.tsx`), so it measures nothing here. The dock floors the
  // safe area itself (`useEdgeInsets`): on an installed Android phone the
  // manifest hides the system bars and every inset is zero, and the corner
  // tabs would otherwise sit where the swipe that brings them back starts.
  return (
    <DockProvider>
    <Tab.Navigator
      tabBar={(props) => <Dock {...props} />}
      // The list. Adding something is the + beside the dock rather than a tab
      // of its own, so there is nowhere else to open — and opening here is how
      // one person finds out what the other added, which with no notifications
      // anywhere in this product is the only way there is.
      initialRouteName="Snags"
      screenOptions={{ headerShown: false }}
    >
      <Tab.Screen name="Snags" component={SnagListScreen} options={{ tabBarLabel: 'List' }} />
      <Tab.Screen name="Profile" component={ProfileScreen} options={{ tabBarLabel: 'You' }} />
    </Tab.Navigator>
    </DockProvider>
  );
}

export default function RootNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Main" component={MainTabs} />
      {/* A sheet, not a push. Triage is a dozen small decisions in a row, and
          a modal presentation keeps the list underneath between them. */}
      <Stack.Screen
        name="SnagDetail"
        component={SnagDetailScreen}
        options={{ presentation: 'modal' }}
      />
      <Stack.Screen name="Household" component={HouseholdScreen} />
      {/* Everything finished, by month: a page read down, so a push. */}
      <Stack.Screen name="History" component={HistoryScreen} />
    </Stack.Navigator>
  );
}
