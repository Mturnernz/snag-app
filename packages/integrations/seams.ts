/**
 * Where two apps meet, each with its own switch, all off.
 *
 * | Seam            | Shown in      | What it joins                                   |
 * |-----------------|---------------|-------------------------------------------------|
 * | `jobItems`      | Issues        | a job to the items it is about                  |
 * | `reportProblem` | Home          | an item to a new job about it                   |
 * | `shopping`      | Home          | an item's part to the shopping list             |
 * | `handover`      | Projects/Home | an installed item to the house record           |
 * | `punchList`     | Projects      | a renovation to the jobs filed against it       |
 * | `calendar`      | Home          | the schedule to a renovation's dates            |
 *
 * **Each variable is written out in full** because Expo replaces
 * `process.env.EXPO_PUBLIC_…` in the source as it bundles: a name built at run
 * time is undefined in every build people install.
 */
export type SeamName =
  | 'jobItems' | 'reportProblem' | 'shopping' | 'handover' | 'punchList' | 'calendar';

const switches: Record<SeamName, () => string | undefined> = {
  jobItems: () => process.env.EXPO_PUBLIC_SEAM_JOB_ITEMS,
  reportProblem: () => process.env.EXPO_PUBLIC_SEAM_REPORT_PROBLEM,
  shopping: () => process.env.EXPO_PUBLIC_SEAM_SHOPPING,
  handover: () => process.env.EXPO_PUBLIC_SEAM_HANDOVER,
  punchList: () => process.env.EXPO_PUBLIC_SEAM_PUNCH_LIST,
  calendar: () => process.env.EXPO_PUBLIC_SEAM_CALENDAR,
};

export const SEAMS = Object.keys(switches) as SeamName[];

/** Off unless the build says exactly `on`. */
export function seamOn(name: SeamName): boolean {
  return switches[name]() === 'on';
}
