import type { HouseDocument, Thing } from '../types';

export const document = (over: Partial<HouseDocument> = {}): HouseDocument => ({
  id: 'd1', householdId: 'h', propertyId: 'p', kind: 'receipt', name: 'Oven receipt', fromName: 'Harvey Norman',
  dated: '2026-08-04', amount: 1299, endsOn: null, notes: null, photoPaths: ['h/a.jpg'], documentPaths: [],
  wholeHouse: false, private: false, things: [], rooms: [], projectId: null, projectName: null, quoteId: null, createdAt: '2026-12-01T00:00:00Z',
  emailedState: null, suggested: { models: [], serials: [], item: null, wholeHouse: false, rooms: [] }, ...over,
});

export const item = (over: Partial<Thing> = {}): Thing => ({
  id: 'oven', householdId: 'h', propertyId: 'p', kind: 'appliance', name: 'Oven', room: 'Kitchen', photoPaths: [],
  documentPaths: [], make: 'Smeg', model: 'SF6400', serial: null, consumables: [], installedAt: null,
  warrantyUntil: null, serviceDays: null, spec: {}, notes: null, ...over,
} as Thing);
