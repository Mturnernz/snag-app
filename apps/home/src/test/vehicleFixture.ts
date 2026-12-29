import type { Snag, Thing } from '../types';
import { item } from './documentFixture';
import { upkeep } from './upkeepFixture';

export const vehicle = (over: Partial<Thing> = {}): Thing => item({
  id: 'boat', kind: 'fabric', name: 'Boat', room: null, make: 'Haines', model: 'V17', serial: 'NZ-ABC123',
  spec: { role: 'vehicle', type: 'boat', manufactured: '2015', length: '5.2 m' }, createdAt: '2026-01-01T00:00:00Z', ...over,
});

export const part = (over: Partial<Thing> = {}): Thing => item({
  id: 'motor', name: 'Outboard', room: null, make: 'Yamaha', model: 'F115', spec: { vehicle: 'boat' },
  createdAt: '2026-01-02T00:00:00Z', ...over,
});

/** One of its dates. */
export const dateJob = (name: string, dueAt: string, over: object = {}, on = vehicle()): Snag => upkeep({
  id: name, description: name, room: null, dueAt, repeatDays: 365, linkedThings: [{ id: on.id, name: on.name }], ...over,
});
