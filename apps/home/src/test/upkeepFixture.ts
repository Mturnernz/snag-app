/** An upkeep job as `mapSnag` hands it over, for the specs. */
export const upkeep = (over: Partial<any> = {}): any => ({
  id: 'u1', reference: 'SNAG-0001', householdId: 'h', propertyId: 'p', kind: 'upkeep',
  room: 'Outside', photoPaths: [], description: 'Clear the gutters', linkedThings: [],
  status: 'open', parts: [], bought: [], needsParts: false,
  dueAt: '2026-12-01T00:00:00.000Z', repeatDays: 180, thingId: null, projectId: null,
  reporterId: 'me', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
  lastDoneAt: null, doneAt: null, propertyName: 'Home', reporterName: 'Me', commentCount: 0,
  thingName: null, thingMake: null, thingModel: null, projectName: null,
  ...over,
});
