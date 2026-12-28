import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import Dock, { DockProvider } from '@snag/app-core/navigation/Dock';
import AccountScreen from '@snag/app-core/screens/AccountScreen';
import HouseholdScreen from '@snag/app-core/screens/HouseholdScreen';
import { MainTabParamList, RootStackParamList } from '../types';
import DocumentDetailScreen from '../screens/DocumentDetailScreen';
import DocumentsScreen from '../screens/DocumentsScreen';
import HouseRoomScreen from '../screens/HouseRoomScreen';
import HouseScreen from '../screens/HouseScreen';
import ScheduleScreen from '../screens/ScheduleScreen';
import ThingDetailScreen from '../screens/ThingDetailScreen';
import UpkeepDetailScreen from '../screens/UpkeepDetailScreen';
import UpkeepScreen from '../screens/UpkeepScreen';

const Tab = createBottomTabNavigator<MainTabParamList>();
const Stack = createNativeStackNavigator<RootStackParamList>();

const AccountTab = () => <AccountScreen />;

function MainTabs() {
  return (
    <DockProvider>
      <Tab.Navigator
        tabBar={(props) => <Dock {...props} />}
        initialRouteName="House"
        screenOptions={{ headerShown: false }}
      >
        <Tab.Screen name="House" component={HouseScreen} options={{ tabBarLabel: 'House' }} />
        <Tab.Screen name="Documents" component={DocumentsScreen} options={{ tabBarLabel: 'Documents' }} />
        <Tab.Screen name="Upkeep" component={UpkeepScreen} options={{ tabBarLabel: 'Upkeep' }} />
        <Tab.Screen name="Profile" component={AccountTab} options={{ tabBarLabel: 'You' }} />
      </Tab.Navigator>
    </DockProvider>
  );
}

export default function RootNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Main" component={MainTabs} />
      {/* A push: a thing opens over the room and comes back to it. */}
      <Stack.Screen name="HouseRoom" component={HouseRoomScreen} />
      {/* Upkeep's jobs by date, opened from its header. A read; it never writes. */}
      <Stack.Screen name="Schedule" component={ScheduleScreen} />
      <Stack.Screen name="DocumentDetail" component={DocumentDetailScreen} options={{ presentation: 'modal' }} />
      <Stack.Screen name="ThingDetail" component={ThingDetailScreen} options={{ presentation: 'modal' }} />
      <Stack.Screen name="UpkeepDetail" component={UpkeepDetailScreen} options={{ presentation: 'modal' }} />
      <Stack.Screen name="Household" component={HouseholdScreen} />
    </Stack.Navigator>
  );
}
