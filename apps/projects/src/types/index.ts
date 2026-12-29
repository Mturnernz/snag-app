// Types live in packages/shared-types. Re-exported so every relative
// `from '../types'` import in this app keeps working.
export * from '@snag/shared-types';

/** This app's own screens. Declared here, not shared: no app may name another's. */
export type RootStackParamList = {
  Main: undefined;
  /** One renovation: the money, the parts of it, the paperwork. */
  ProjectDetail: { projectId: string };
  Household: { householdId?: string } | undefined;
};

export type MainTabParamList = {
  /** `newProject` is the dock's + pressed on the You tab: a stamp, new each press. */
  Projects: { newProject?: number } | undefined;
  Profile: undefined;
};
