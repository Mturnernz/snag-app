import { dayKey } from '@snag/supabase-queries';

import type { DocumentKind, HouseDocument, Snag, Thing } from '../types';
import { isWorkDone, ownerOf, roleOf, type HistoryEntry } from './record';

/**
 * Boats, cars and caravans.
 *
 * **Each is a place on somebody's account, with its own people**, holding one
 * row in `home.things` (`spec.role` = `vehicle`, `spec.type`) that its page is
 * drawn from. `spec.own` says so: whatever is filed there is about it.
 *
 * One added before that (20261231090000) may still be kept inside a home, where
 * only what points at it is about it: its parts and facts by `spec.vehicle`,
 * its documents through `document_things`, its dates as `upkeep` jobs linked
 * to it. Both write those links, so either is read the same way. Its plate or hull number is `serial`, which is
 * what a document is matched on.
 */
export type VehicleType = 'boat' | 'car' | 'caravan' | 'other';

export interface VehicleKind {
  label: string;
  /** What else it covers, where somebody chooses one. */
  detail: string;
  idLabel: string;
  /** Asked for beside the maker and the year. */
  length: boolean;
  /** The dates each has, and how often each usually comes round. */
  dates: { name: string; days: number }[];
}

const YEAR = 365;

export const VEHICLES: Record<VehicleType, VehicleKind> = {
  boat: {
    label: 'Boat',
    detail: 'Including the trailer and engine',
    idLabel: 'Hull number',
    length: true,
    dates: [
      { name: 'Engine service', days: YEAR },
      { name: 'Trailer warrant', days: YEAR },
      { name: 'Trailer registration', days: YEAR },
      { name: 'Insurance', days: YEAR },
    ],
  },
  car: {
    label: 'Car',
    detail: 'Or a van, ute or motorbike',
    idLabel: 'Number plate',
    length: false,
    dates: [
      { name: 'Warrant of fitness', days: YEAR },
      { name: 'Registration', days: YEAR },
      { name: 'Service', days: YEAR },
      { name: 'Insurance', days: YEAR },
    ],
  },
  caravan: {
    label: 'Caravan',
    detail: 'Or a motorhome',
    idLabel: 'Number plate',
    length: true,
    dates: [
      { name: 'Warrant of fitness', days: YEAR },
      { name: 'Registration', days: YEAR },
      { name: 'Electrical warrant', days: 4 * YEAR },
      { name: 'Self-containment certificate', days: 4 * YEAR },
      { name: 'Insurance', days: YEAR },
    ],
  },
  other: {
    label: 'Something else',
    detail: 'Such as a horse float, bike or tractor',
    idLabel: 'Serial number or plate',
    length: false,
    dates: [{ name: 'Service', days: YEAR }, { name: 'Insurance', days: YEAR }],
  },
};
export const VEHICLE_TYPES = Object.keys(VEHICLES) as VehicleType[];

export const isVehicle = (thing: Thing) => roleOf(thing) === 'vehicle';
/** Whether it has a place of its own, rather than being kept inside a home. */
export const hasOwnPlace = (vehicle: Thing) => vehicle.spec.own === 'yes';
/** Filed at its own place and pointing at nothing, so about it all the same. */
const filedWith = (vehicle: Thing, one: { propertyId: string }) => hasOwnPlace(vehicle) && one.propertyId === vehicle.propertyId;
export const typeOf = (vehicle: Thing): VehicleType => (
  VEHICLE_TYPES.includes(vehicle.spec.type as VehicleType) ? vehicle.spec.type as VehicleType : 'other'
);

const oldestFirst = (a: Thing, b: Thing) => a.createdAt.localeCompare(b.createdAt);
export const vehiclesOf = (things: Thing[]) => things.filter(isVehicle).sort(oldestFirst);
export const partsOf = (vehicle: Thing, things: Thing[]) => things
  .filter((t) => (t.spec?.vehicle === vehicle.id || filedWith(vehicle, t)) && roleOf(t) === null).sort(oldestFirst);
export const vehicleFacts = (vehicle: Thing, things: Thing[]) => things
  .filter((t) => (t.spec?.vehicle === vehicle.id || filedWith(vehicle, t)) && roleOf(t) === 'fact').sort(oldestFirst);

/** *2019 Mazda Demio*, or what kind of thing it is when that is all there is. */
export function vehicleLine(vehicle: Thing): string {
  const words = [vehicle.spec.manufactured, vehicle.make, vehicle.model].map((w) => w?.trim()).filter(Boolean).join(' ');
  if (words) return words;
  const { label } = VEHICLES[typeOf(vehicle)];
  return typeOf(vehicle) === 'other' || label.toLowerCase() === vehicle.name?.trim().toLowerCase() ? '' : label;
}

// ---------------------------------------------------------------------- dates

export interface VehicleDate {
  name: string;
  /** How often it usually comes round, offered when it is first set. */
  days: number;
  job: Snag | null;
}

/** The dates its kind has, set or not, then any other date recorded against it or a part of it. */
export function datesOf(vehicle: Thing, things: Thing[], jobs: Snag[]): VehicleDate[] {
  const about = new Set([vehicle.id, ...partsOf(vehicle, things).map((t) => t.id)]);
  const mine = jobs
    .filter((job) => job.status !== 'done' && (filedWith(vehicle, job) || job.linkedThings.some((t) => about.has(t.id))))
    .sort((a, b) => (a.dueAt ?? '9').localeCompare(b.dueAt ?? '9'));
  const used = new Set<string>();
  const known = VEHICLES[typeOf(vehicle)].dates.map(({ name, days }) => {
    const job = mine.find((one) => one.description?.trim() === name && (one.linkedThings.some((t) => t.id === vehicle.id)
      || (one.linkedThings.length === 0 && filedWith(vehicle, one))));
    if (job) used.add(job.id);
    return { name, days, job: job ?? null };
  });
  return [
    ...known,
    ...mine.filter((job) => !used.has(job.id))
      .map((job) => ({ name: job.description?.trim() || 'Service', days: job.repeatDays ?? YEAR, job })),
  ];
}

/** *Mazda warrant of fitness*: a vehicle's date read away from its own page. Null for any other job. */
export function vehicleJobTitle(job: Snag, vehicles: Thing[]): string | null {
  const vehicle = vehicles.find((one) => job.linkedThings.some((t) => t.id === one.id));
  const name = job.description?.trim();
  if (!vehicle || !name) return null;
  // Initials stay as they are typed: *WOF*, never *wOF*.
  const said = /^[A-Z][a-z]/.test(name) ? name[0].toLowerCase() + name.slice(1) : name;
  return `${vehicle.name} ${said}`;
}

const DATE_WORDS: [RegExp, RegExp][] = [
  [/electric/i, /^electrical warrant$/i],
  [/self.?contain/i, /^self-containment/i],
  [/\b(wof|cof|warrant)\b/i, /warrant/i],
  [/\b(registration|rego|licen[cs]e)\b/i, /registration/i],
];

/**
 * Which of its dates a paper sets: a new warrant moves the warrant's, a renewed
 * policy the insurance's. Null when the paper says nothing about one, ends in
 * the past, or ends no later than the date already there, so filing last year's
 * warrant never moves this year's back.
 */
export function dateSetBy(
  paper: { kind: DocumentKind | null; name: string; endsOn: string | null }, dates: VehicleDate[], today: string,
): VehicleDate | null {
  if (!paper.endsOn || paper.endsOn < today) return null;
  // A warranty is not a warrant, and a shop's receipt renews nothing.
  if (paper.kind === 'warranty' || paper.kind === 'receipt' || paper.kind === 'note') return null;
  const wanted = paper.kind === 'insurance'
    ? /^insurance$/i
    : DATE_WORDS.find(([said]) => said.test(paper.name))?.[1];
  const found = wanted ? dates.find((date) => wanted.test(date.name)) : undefined;
  if (!found) return null;
  return found.job?.dueAt && dayKey(found.job.dueAt) >= paper.endsOn ? null : found;
}

// ------------------------------------------------------------------ documents

/** The documents for this vehicle or any part of it. */
export function vehicleDocuments(vehicle: Thing, things: Thing[], documents: HouseDocument[]): HouseDocument[] {
  const about = new Set([vehicle.id, ...partsOf(vehicle, things).map((t) => t.id)]);
  return documents.filter((d) => filedWith(vehicle, d) || d.things.some((t) => about.has(t.id)));
}

/** The home's own documents: its house papers, its items', and any with nothing chosen yet. */
export function homeDocuments(things: Thing[], documents: HouseDocument[]): HouseDocument[] {
  const vehicles = new Set(things.filter((t) => isVehicle(t) || ownerOf(t, things)).map((t) => t.id));
  return documents.filter((d) => d.wholeHouse || d.things.length === 0 || d.things.some((t) => !vehicles.has(t.id)));
}

// --------------------------------------------------------------------- history

const DAY = 86_400_000;
const apart = (a: string, b: string) => Math.abs(new Date(a).getTime() - new Date(b).getTime()) / DAY;

/**
 * What has been done to it and its parts, newest first: the work somebody typed
 * in, and every dated receipt and certificate. A receipt for work already typed
 * in, the same amount within a month, is that work and not a second cost.
 */
export function vehicleHistory(vehicle: Thing, things: Thing[], documents: HouseDocument[]): HistoryEntry[] {
  const mine = vehicleDocuments(vehicle, things, documents);
  const work = mine.filter(isWorkDone);
  const papers = mine.filter((d) => (d.kind === 'receipt' || d.kind === 'certificate') && d.dated
    && !work.some((w) => d.amount !== null && w.amount === d.amount && apart(w.dated!, d.dated!) <= 31));
  return [...work, ...papers].map((d) => {
    const part = d.things.some((t) => t.id === vehicle.id) ? null : d.things[0]?.name;
    return {
      key: d.id,
      title: isWorkDone(d) && part ? `${part}: ${d.name}` : d.name,
      when: d.dated!, by: d.fromName, amount: d.amount, documentId: d.id,
    };
  }).sort((a, b) => b.when.localeCompare(a.when));
}

/** What those come to, or null when none of them has a cost. */
export function spent(history: HistoryEntry[]): number | null {
  const costs = history.map((one) => one.amount).filter((n): n is number => n !== null);
  return costs.length > 0 ? Math.round(costs.reduce((a, b) => a + b, 0) * 100) / 100 : null;
}
