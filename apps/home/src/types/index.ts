// Types live in packages/shared-types. Re-exported so every relative
// `from '../types'` import in this app keeps working.
export * from '@snag/shared-types';

/** This app's own screens. Declared here, not shared: no app may name another's. */
export type RootStackParamList = {
  Main: undefined;
  /** A thing's spec sheet. */
  ThingDetail: { thingId: string };
  /** One room of the house record. `null` is Whole house. */
  HouseRoom: { room: string | null };
  /** One job that comes round. It is a `home.snags` row, so the param says so. */
  UpkeepDetail: { snagId: string };
  Household: undefined;
};

export type MainTabParamList = {
  House: undefined;
  /** `newJob` is the dock's + pressed on Schedule or You: a stamp, new each press. */
  Upkeep: { newJob?: number } | undefined;
  Schedule: undefined;
  Profile: undefined;
};
