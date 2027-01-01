import { PLACE_AREAS, ROOM_SUGGESTIONS } from '@snag/shared-types';

import { drawing, DRAWINGS, type DrawingName } from '../drawings/art';
import { ITEM_ART } from '../drawings/items';
import { drawingFor } from './itemDrawing';

it('draws every shape with a number in it', () => {
  for (const name of Object.keys(DRAWINGS) as DrawingName[]) expect(drawing(name)).not.toMatch(/undefined|NaN/);
});

// What each says is the thing, so the order of the list is pinned with it.
const SAID: Partial<Record<DrawingName, string[]>> = {
  microwave: ['Microwave', 'Microwave oven', 'Combi micro-wave'],
  oven: ['Oven', 'Steam oven', 'Warming drawer'],
  stove: ['Cooktop and Oven', 'Oven and cooktop', 'Gas stove'],
  cooktop: ['Cooktop', 'Induction hob'],
  rangehood: ['Rangehood', 'Range hood'],
  wineFridge: ['Wine fridge', 'Wine cooler', 'Drinks fridge'],
  fridge: ['Fridge/freezer', 'Fridge', 'Bar fridge', 'Ice maker'],
  chestFreezer: ['Chest Freezer', 'Freezer'],
  dishwasher: ['Dishwasher', 'Bosch dish washer'],
  mixer: ['Stand mixer'],
  tap: ['Sink Tap', 'Kitchen mixer', 'Tapware'],
  instantHot: ['Boiling water tap'],
  kitchenSink: ['Kitchen sink'],
  toilet: ['Toilet'],
  basin: ['Vanity', 'Laundry tub'],
  shower: ['Shower mixer'],
  hotWater: ['Gas water heater'],
  cylinder: ['Hot water cylinder', 'Hot water heat pump'],
  waterTank: ['Water tank'],
  gasBottle: ['Gas bottle', 'LPG cylinder'],
  heatPump: ['Heat pump', 'Heat pump · indoor', 'Heat pump head', 'Air conditioner'],
  heatPumpOutdoor: ['Heat pump · outdoor unit'],
  controller: ['Heat pump controller'],
  underfloor: ['Underfloor Heating'],
  towelRail: ['Heated towel rail'],
  ventilation: ['Extractor fan', 'Moisture Master', 'Bathroom fan'],
  ceilingFan: ['Ceiling fan'],
  radiator: ['Panel heater'],
  washer: ['Washing machine'],
  dryer: ['Dryer', 'Heat pump dryer'],
  washerDryer: ['Washer dryer', 'Washer/dryer'],
  hairDryer: ['Hair dryer'],
  waterBlaster: ['Water blaster', 'Pressure washer'],
  robotVacuum: ['Robot vacuum'],
  poolCleaner: ['Pool cleaner'],
  smokeAlarm: ['Smoke alarm', 'Fire alarm', 'Carbon monoxide alarm'],
  alarmPanel: ['Security Alarm'],
  babyMonitor: ['Baby monitor'],
  computer: ['Monitor', 'Laptop'],
  speaker: ['Home speakers', 'Outdoor speaker', 'Sonos'],
  soundbar: ['Sound bar'],
  television: ['TV', 'Smart television'],
  carCharger: ['EV charger'],
  houseBattery: ['Solar battery'],
  solar: ['Solar panels'],
  power: ['Switchboard'],
  lightSwitch: ['Light switch', 'Dimmer'],
  skylight: ['Skylight'],
  downlight: ['Downlights'],
  garageDoor: ['Garage door opener'],
  lock: ['Door lock'],
  handle: ['Door handles'],
  door: ['Front door'],
  pump: ['Bilge pump', 'Pool pump'],
};

it.each(Object.entries(SAID))('draws a %s', (name, words) => {
  for (const said of words!) expect([said, drawingFor(said)]).toEqual([said, name]);
});

it('reads whole words, and says nothing of a name it does not know', () => {
  for (const name of ['Panasonic', 'Trailer', 'Bathroom', 'Ovenproof dish', '', null]) expect(drawingFor(name)).toBeNull();
});

it('has a drawing for every appliance the app suggests', () => {
  const suggested = [...Object.values(ROOM_SUGGESTIONS).flat(), ...Object.values(PLACE_AREAS).flat().flatMap((a) => a.suggestions)]
    .filter((one) => one.kind === 'appliance').map((one) => one.name);
  expect(suggested.filter((name) => !drawingFor(name))).toEqual([]);
});

it('draws nothing no name can reach', () => {
  const words = require('fs').readFileSync(require.resolve('./itemDrawing'), 'utf8') as string;
  expect(Object.keys(ITEM_ART).filter((name) => !['appliance', 'pack'].includes(name) && !words.includes(`'${name}'`))).toEqual([]);
});
