// Types live in packages/shared-types. Re-exported so every relative
// `from '../types'` import in this app keeps working.
export * from '@snag/shared-types';

/** This app's own screens. Declared here, not shared: no app may name another's. */
export type RootStackParamList = {
  Main: { screen: keyof MainTabParamList } | undefined;
  /** A thing's spec sheet. */
  ThingDetail: { thingId: string };
  /** One job. Also a `home.snags` row; a service date is `UpkeepDetail`. */
  Job: { snagId: string };
  /** Everything the jobs need from the shop. */
  ToBuy: undefined;
  FinishedJobs: undefined;
  SendJobs: undefined;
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
  /** One renovation. Also a `home.projects` row, which Snag Projects opens too. */
  Renovation: { projectId: string };
  /** Everything of one sort on it. */
  RenovationList: { projectId: string; show: 'invoices' | 'documents' | 'items' };
  ShutOff: { thingId: string };
  /** Service dates. */
  Upkeep: undefined;
  /** The account. Its name is the shared one, which is also what `/you` opens. */
  Profile: undefined;
  Household: { householdId?: string } | undefined;
};

export type MainTabParamList = {
  House: undefined;
  Jobs: undefined;
  Renovations: undefined;
  Documents: undefined;
};
