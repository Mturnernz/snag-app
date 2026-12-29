// Types live in packages/shared-types. Re-exported so every relative
// `from '../types'` import in this app keeps working.
export * from '@snag/shared-types';

/** This app's own screens. Declared here, not shared: no app may name another's. */
export type RootStackParamList = {
  Main: undefined;
  SnagDetail: { snagId: string };
  /** Every finished job, by month. */
  History: undefined;
  Household: { householdId?: string } | undefined;
};

export type MainTabParamList = {
  /** `newJob` is the dock's + pressed on the You tab: a stamp, new each press. */
  Snags: { newJob?: number } | undefined;
  Profile: undefined;
};
