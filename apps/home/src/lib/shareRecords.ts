import {
  documentName, exportDateStamp, formatExactDate, formatMoney, dayKey, describeCycle, thingDetailLine, thingExportTable,
  thingHeadline, WHOLE_HOUSE, type ExportTable,
} from '@snag/supabase-queries';

import type { HouseDocument, Snag, Thing } from '../types';
import { dateWords, historyOf, isWorkDone } from './record';
import { datesOf, partsOf, spent, vehicleDocuments, vehicleFacts, vehicleHistory, vehicleLine, VEHICLES, typeOf } from './vehicles';

export const HOUSE = 'house';

/** A document that goes in the PDF after the records: its name, and the files behind it. */
export interface SharedPaper { name: string; paths: string[] }
const paperOf = (d: HouseDocument): SharedPaper => ({ name: d.name, paths: [...d.photoPaths, ...d.documentPaths] });
const filesOf = (thing: Thing): SharedPaper[] => thing.documentPaths.map((path) => ({ name: documentName(path), paths: [path] }));

/** Every document chosen, once each, that has a file behind it. */
export function papersFor(
  chosen: Thing[], documents: HouseDocument[], house: boolean, rooms: Set<string> = new Set(),
): SharedPaper[] {
  const ids = new Set(chosen.map((t) => t.id));
  return [
    ...documents.filter((d) => !isWorkDone(d) && ((house && d.wholeHouse) || d.things.some((t) => ids.has(t.id))
      || d.rooms.some((r) => rooms.has(r.id)))).map(paperOf),
    ...chosen.flatMap(filesOf),
  ].filter((paper) => paper.paths.length > 0);
}

/** The chosen records as a table: every item's details, its work done and its documents by name. */
export function recordTable(
  things: Thing[], documents: HouseDocument[], house: boolean, place: string, household: string,
  rooms: Set<string> = new Set(),
): ExportTable {
  const table = thingExportTable(things, { household, place, scope: 'Chosen records', stamp: exportDateStamp() });
  const papers = (thing: Thing) => [
    ...documents.filter((d) => !isWorkDone(d) && d.things.some((t) => t.id === thing.id)).map((d) => d.name),
    ...thing.documentPaths.map(documentName),
  ].join('; ');
  const work = (thing: Thing) => historyOf(thing, documents, null)
    .map((one) => [one.title, dateWords(one.when), one.by].filter(Boolean).join(', ')).join('; ');
  // The count of documents gives way to their names.
  const rows = table.rows.map((row, i) => [...row.slice(0, -1), papers(things[i]), work(things[i])]);
  if (house) {
    for (const paper of documents.filter((d) => d.wholeHouse)) {
      const blank = table.columns.map(() => '');
      blank[0] = WHOLE_HOUSE;
      blank[1] = 'Document';
      blank[2] = paper.name;
      rows.push([...blank, '']);
    }
  }
  // One line for a paper about several rooms, naming the ones chosen.
  for (const paper of documents) {
    const its = paper.rooms.filter((r) => rooms.has(r.id));
    if (its.length === 0) continue;
    const blank = table.columns.map(() => '');
    blank[0] = its.map((r) => r.name).join(', ');
    blank[1] = 'Document';
    blank[2] = paper.name;
    rows.push([...blank, '']);
  }
  return { ...table, name: `${place} records`, columns: [...table.columns, 'Work done'], rows };
}

export type VehiclePart = 'details' | 'dates' | 'work' | 'parts' | 'documents' | 'facts';

/** One boat, car or caravan, in the order its page is in. Only the parts that hold something. */
export function vehicleParts(vehicle: Thing, things: Thing[], documents: HouseDocument[], jobs: Snag[]) {
  const dates = datesOf(vehicle, things, jobs).filter((d) => d.job?.dueAt);
  const work = vehicleHistory(vehicle, things, documents);
  const parts = partsOf(vehicle, things);
  const papers = [
    ...papersFor([], vehicleDocuments(vehicle, things, documents).map((d) => ({ ...d, wholeHouse: true })), true),
    ...parts.flatMap(filesOf),
  ];
  const facts = vehicleFacts(vehicle, things);
  const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const rows: { id: VehiclePart; title: string; detail: string; empty: boolean }[] = [
    {
      id: 'details', title: 'Details', empty: false,
      detail: ['name', vehicle.serial ? VEHICLES[typeOf(vehicle)].idLabel.toLowerCase() : null, 'photo']
        .filter((w) => w && (w !== 'photo' || vehicle.photoPaths.length > 0)).join(', ').replace(/^n/, 'N'),
    },
    { id: 'dates', title: 'Dates', detail: count(dates.length, 'date'), empty: dates.length === 0 },
    { id: 'work', title: 'Work done', detail: `${count(work.length, 'entry', 'entries')}, with what each cost`, empty: work.length === 0 },
    { id: 'parts', title: 'Parts and gear', detail: count(parts.length, 'part'), empty: parts.length === 0 },
    { id: 'documents', title: 'Documents', detail: `${count(papers.length, 'document')}, added after the records`, empty: papers.length === 0 },
    { id: 'facts', title: 'Facts', detail: count(facts.length, 'fact'), empty: facts.length === 0 },
  ];
  return { rows: rows.filter((r) => !r.empty), dates, work, parts, papers, facts };
}

export function vehicleTable(
  vehicle: Thing, holds: ReturnType<typeof vehicleParts>, picked: (part: VehiclePart) => boolean,
): ExportTable {
  const { idLabel } = VEHICLES[typeOf(vehicle)];
  const rows: string[][] = [];
  if (picked('details')) {
    rows.push(['Details', vehicle.name ?? '', vehicleLine(vehicle), '', '']);
    if (vehicle.serial) rows.push(['Details', idLabel, vehicle.serial, '', '']);
    if (vehicle.spec.length) rows.push(['Details', 'Length', vehicle.spec.length, '', '']);
  }
  if (picked('dates')) {
    for (const { name, job } of holds.dates) {
      rows.push(['Dates', name, job!.repeatDays ? `Every ${describeCycle(job!.repeatDays)}` : '', formatExactDate(dayKey(job!.dueAt!)) ?? '', '']);
    }
  }
  if (picked('work')) {
    for (const one of holds.work) {
      rows.push(['Work done', one.title, one.by ?? '', formatExactDate(one.when) ?? '', one.amount === null ? '' : formatMoney(one.amount) ?? '']);
    }
    const total = spent(holds.work);
    if (total !== null) rows.push(['Work done', 'Recorded so far', '', '', formatMoney(total) ?? '']);
  }
  if (picked('parts')) for (const part of holds.parts) rows.push(['Parts and gear', thingHeadline(part), thingDetailLine(part) ?? '', '', '']);
  if (picked('documents')) for (const paper of holds.papers) rows.push(['Documents', paper.name, '', '', '']);
  if (picked('facts')) for (const fact of holds.facts) rows.push(['Facts', fact.name ?? '', fact.notes ?? '', '', '']);
  return {
    name: `${vehicle.name} records`,
    subtitle: formatExactDate(exportDateStamp()) ?? '',
    columns: ['Section', 'Name', 'Detail', 'Date', 'Cost'],
    rows,
  };
}
