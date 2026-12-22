import React from 'react';
import { registerRootComponent } from 'expo';

import Boot from '@snag/app-core/Boot';
import { configureApp } from '@snag/app-core/config';
import { config } from './src/appConfig';

configureApp(config);

// Boot, not App: the colour scheme has to be known before the first stylesheet
// is built, so Boot settles it and then requires App. See Boot.tsx.
function Root() {
  return <Boot loadApp={() => require('./App').default} />;
}

registerRootComponent(Root);
