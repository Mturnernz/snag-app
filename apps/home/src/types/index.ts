// Types live in packages/shared-types. Re-exported so every relative
// `from '../types'` import in this app keeps working.
export * from '@snag/shared-types';

/** This app's own screens. Declared here, not shared: no app may name another's. */
export type RootStackParamList = {
  Main: { screen: keyof MainTabParamList } | undefined;
  /** A thing's spec sheet. */
  ThingDetail: { thingId: string };
  /** One room of the house record. `null` is Whole house. */
  HouseRoom: { room: string | null };
  /** Paint, tiles and flooring, each once with every room it is in. */
  Finishes: undefined;
  /** One of them, by any record of it. */
  Finish: { thingId: string };
  /** One job that comes round. It is a `home.snags` row, so the param says so. */
  UpkeepDetail: { snagId: string };
  /** `sort` opens it on *What is it for?*. */
  DocumentDetail: { documentId: string; sort?: boolean };
  /** Searches for the papers already in somebody's email, and the ones that have come. */
  FindPapers: undefined;
  CheckPapers: undefined;
  ShutOff: { thingId: string };
  /** Service dates: a list, and the same by month. */
  Upkeep: undefined;
  Schedule: undefined;
  ShareRecords: undefined;
  /** The account. Its name is the shared one, which is also what `/you` opens. */
  Profile: undefined;
  Household: { householdId?: string } | undefined;
};

export type MainTabParamList = {
  House: undefined;
  Documents: undefined;
};
