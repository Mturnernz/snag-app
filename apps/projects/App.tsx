import React from 'react';

import AppShell from '@snag/app-core/AppShell';
import RootNavigator from './src/navigation';
import { linking } from './src/navigation/linking';

/** Sign-in, joining and setup are the shared shell's; what follows is this app's. */
export default function App() {
  return <AppShell Navigator={RootNavigator} linking={linking} />;
}
