import React, { useState } from 'react';
import { View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator, type NativeStackScreenProps } from '@react-navigation/native-stack';

import ScreenHeader from '@snag/app-core/components/ScreenHeader';
import { groupedStyles } from '@snag/app-core/components/Grouped';
import { DockProvider } from '@snag/app-core/navigation/Dock';
import AccountScreen from '@snag/app-core/screens/AccountScreen';
import HouseholdScreen from '@snag/app-core/screens/HouseholdScreen';
import { useVehicles, VehiclesProvider } from '../hooks/useVehicles';
import ShutOffsSheet from '../components/ShutOffsSheet';
import { MainTabParamList, RootStackParamList } from '../types';
import CheckPapersScreen from '../screens/CheckPapersScreen';
import DocumentDetailScreen from '../screens/DocumentDetailScreen';
import DocumentsScreen from '../screens/DocumentsScreen';
import FindPapersScreen from '../screens/FindPapersScreen';
import FinishScreen from '../screens/FinishScreen';
import FinishesScreen from '../screens/FinishesScreen';
import HouseRoomScreen from '../screens/HouseRoomScreen';
import FinishedJobsScreen from '../screens/FinishedJobsScreen';
import HouseScreen from '../screens/HouseScreen';
import JobScreen from '../screens/JobScreen';
import JobsScreen from '../screens/JobsScreen';
import RenovationListScreen from '../screens/RenovationListScreen';
import RenovationScreen from '../screens/RenovationScreen';
import RenovationsScreen from '../screens/RenovationsScreen';
import SendJobsScreen from '../screens/SendJobsScreen';
import ShutOffScreen from '../screens/ShutOffScreen';
import ThingDetailScreen from '../screens/ThingDetailScreen';
import ToBuyScreen from '../screens/ToBuyScreen';
import UpkeepDetailScreen from '../screens/UpkeepDetailScreen';
import UpkeepScreen from '../screens/UpkeepScreen';
import RecordBar from './RecordBar';

const Tab = createBottomTabNavigator<MainTabParamList>();
const Stack = createNativeStackNavigator<RootStackParamList>();

function Account({ navigation }: NativeStackScreenProps<RootStackParamList, 'Profile'>) {
  return (
    <View style={groupedStyles.screen}>
      <ScreenHeader title="Account" onBack={() => navigation.goBack()} />
      <AccountScreen pushed />
    </View>
  );
}

function MainTabs({ navigation }: NativeStackScreenProps<RootStackParamList, 'Main'>) {
  const [shutOffs, setShutOffs] = useState(false);
  const { vehicle } = useVehicles();
  return (
    <DockProvider>
      <Tab.Navigator
        tabBar={(props) => <RecordBar {...props} onShutOffs={vehicle ? undefined : () => setShutOffs(true)} />}
        initialRouteName="House"
        screenOptions={{ headerShown: false }}
      >
        <Tab.Screen name="House" component={HouseScreen} options={{ tabBarLabel: 'Records' }} />
        <Tab.Screen name="Jobs" component={JobsScreen} options={{ tabBarLabel: 'Jobs' }} />
        <Tab.Screen name="Renovations" component={RenovationsScreen} options={{ tabBarLabel: 'Renovations' }} />
        <Tab.Screen name="Documents" component={DocumentsScreen} options={{ tabBarLabel: 'All documents' }} />
      </Tab.Navigator>
      <ShutOffsSheet
        visible={shutOffs}
        onClose={() => setShutOffs(false)}
        onOpen={(thingId) => {
          setShutOffs(false);
          navigation.navigate('ShutOff', { thingId });
        }}
      />
    </DockProvider>
  );
}

export default function RootNavigator() {
  return (
    <VehiclesProvider>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Main" component={MainTabs} />
        {/* A room is a card over the page it was opened from, closed with its x. Whole house is a page. */}
        <Stack.Screen
          name="HouseRoom"
          component={HouseRoomScreen}
          options={({ route }) => (route.params.room === null
            ? {}
            : { presentation: 'transparentModal', animation: 'fade' })}
        />
        <Stack.Screen name="Finishes" component={FinishesScreen} />
        <Stack.Screen name="Finish" component={FinishScreen} />
        <Stack.Screen name="ThingDetail" component={ThingDetailScreen} />
        {/* So is a job. */}
        <Stack.Screen
          name="Job"
          component={JobScreen}
          options={{ presentation: 'transparentModal', animation: 'fade' }}
        />
        <Stack.Screen name="ToBuy" component={ToBuyScreen} />
        <Stack.Screen name="FinishedJobs" component={FinishedJobsScreen} />
        <Stack.Screen name="SendJobs" component={SendJobsScreen} />
        {/* So is a renovation, and each of its lists. */}
        <Stack.Screen
          name="Renovation"
          component={RenovationScreen}
          options={{ presentation: 'transparentModal', animation: 'fade' }}
        />
        <Stack.Screen
          name="RenovationList"
          component={RenovationListScreen}
          options={{ presentation: 'transparentModal', animation: 'fade' }}
        />
        {/* So is a document. */}
        <Stack.Screen
          name="DocumentDetail"
          component={DocumentDetailScreen}
          options={{ presentation: 'transparentModal', animation: 'fade' }}
        />
        <Stack.Screen name="FindPapers" component={FindPapersScreen} />
        <Stack.Screen name="CheckPapers" component={CheckPapersScreen} />
        <Stack.Screen name="ShutOff" component={ShutOffScreen} />
        <Stack.Screen name="Upkeep" component={UpkeepScreen} />
        <Stack.Screen name="UpkeepDetail" component={UpkeepDetailScreen} />
        <Stack.Screen name="Profile" component={Account} />
        <Stack.Screen name="Household" component={HouseholdScreen} />
      </Stack.Navigator>
    </VehiclesProvider>
  );
}
