import type { Snag } from '../types';
import { upkeep } from './upkeepFixture';

/** A job as `mapSnag` hands it over, for the specs. */
export const job = (over: Partial<any> = {}): Snag => upkeep({
  id: 'j1', kind: 'issue', description: 'Tap drips', room: 'Laundry', dueAt: null, repeatDays: null, ...over,
});
export const about = (id: string, name: string, over: object = {}) => ({
  id, name, room: 'Kitchen', make: 'Bosch', model: 'SMS6HAI01A', kind: 'appliance', ...over,
});
