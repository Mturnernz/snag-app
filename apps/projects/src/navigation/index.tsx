import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import Dock, { DockProvider } from '@snag/app-core/navigation/Dock';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import AccountScreen from '@snag/app-core/screens/AccountScreen';
import HouseholdScreen from '@snag/app-core/screens/HouseholdScreen';
import { MainTabParamList, RootStackParamList } from '../types';
import ProjectDetailScreen from '../screens/ProjectDetailScreen';
import ProjectsScreen from '../screens/ProjectsScreen';
import NotOpenYetScreen from '../screens/NotOpenYetScreen';

const Tab = createBottomTabNavigator<MainTabParamList>();
const Stack = createNativeStackNavigator<RootStackParamList>();

/**
 * Projects is open to the accounts it has been turned on for
 * (`profiles.projects_enabled`), as it was when it was a tab. Everybody else
 * can sign in, and is told so rather than shown an empty list they could fill
 * and then lose.
 */
function MainTabs() {
  const { profile } = useHousehold();
  const open = profile.projectsEnabled;
  return (
    <DockProvider>
      <Tab.Navigator
        tabBar={(props) => <Dock {...props} plus={open} />}
        initialRouteName="Projects"
        screenOptions={{ headerShown: false }}
      >
        <Tab.Screen
          name="Projects"
          component={open ? ProjectsScreen : NotOpenYetScreen}
          options={{ tabBarLabel: 'Projects' }}
        />
        <Tab.Screen name="Profile" component={AccountTab} options={{ tabBarLabel: 'You' }} />
      </Tab.Navigator>
    </DockProvider>
  );
}

const AccountTab = () => <AccountScreen />;

export default function RootNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Main" component={MainTabs} />
      {/* A push, not a sheet: a project is a page you read. Registered whatever
          the setting says, so a link somebody was sent opens the page. */}
      <Stack.Screen name="ProjectDetail" component={ProjectDetailScreen} />
      <Stack.Screen name="Household" component={HouseholdScreen} />
    </Stack.Navigator>
  );
}
