import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { dayKey, describeCycle, formatDayFirst, parseLooseDate } from '@snag/supabase-queries';
import DateField from '@snag/app-core/components/DateField';
import { PrimaryButton } from '@snag/app-core/components/Grouped';
import Sheet from '@snag/app-core/components/Sheet';
import { Text } from '@snag/app-core/components/Text';
import { Colors, Typography } from '@snag/app-core/constants/theme';
import { createThing, createVehicle, renameProperty, updateThing } from '@snag/app-core/lib/supabase';

import { hasOwnPlace, VEHICLES, VEHICLE_TYPES, type VehicleDate, type VehicleType, typeOf } from '../lib/vehicles';
import type { Thing } from '../types';
import { Chip } from './DocumentFields';
import FieldBox from './FieldBox';
import { LinkButton } from './RecordParts';

/** One press at a time, with a refusal said on the sheet and everything still typed. */
export function useWrite(visible: boolean) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    if (!visible) return;
    setBusy(false);
    setProblem(null);
  }, [visible]);
  async function write(run: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await run();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Couldn't save that. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return { busy, setProblem, write, said: problem
    ? <Text style={styles.problem} accessibilityRole="alert">{problem}</Text> : null };
}

/**
 * Adding a boat, car or caravan to this person's account, or changing its
 * details. One with a place of its own shares its name with that place.
 */
export function VehicleForm({ visible, type: opened, vehicle, suggested = '', taken = [], onClose, onSaved }: {
  visible: boolean;
  type: VehicleType;
  /** The one being changed. */
  vehicle: Thing | null;
  suggested?: string;
  /** The names already along the top, which two records cannot share. */
  taken?: string[];
  onClose: () => void;
  onSaved: (saved: Thing) => void;
}) {
  const [type, setType] = useState(opened);
  const [name, setName] = useState('');
  const [plate, setPlate] = useState('');
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState('');
  const [length, setLength] = useState('');
  const { busy, setProblem, write, said } = useWrite(visible);
  useEffect(() => {
    if (!visible) return;
    setType(opened);
    setName(vehicle?.name ?? suggested);
    setPlate(vehicle?.serial ?? '');
    setMake(vehicle?.make ?? '');
    setModel(vehicle?.model ?? '');
    setYear(vehicle?.spec.manufactured ?? '');
    setLength(vehicle?.spec.length ?? '');
    // Set up once per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const kind = VEHICLES[type];
  // A boat's place is a boat's, so only what is on wheels can be corrected there.
  const types = !vehicle ? [] : hasOwnPlace(vehicle)
    ? opened === 'boat' ? [] : VEHICLE_TYPES.filter((one) => one !== 'boat') : VEHICLE_TYPES;
  function save() {
    const called = name.trim();
    if (!called) return setProblem('Enter a name.');
    if (called.toLowerCase() !== vehicle?.name?.toLowerCase() && taken.some((one) => one.toLowerCase() === called.toLowerCase())) {
      return setProblem(`You already have a record called ${called}. Enter a different name.`);
    }
    if (year.trim() && !/^(19|20)\d{2}$/.test(year.trim())) return setProblem('Enter the year as four numbers, such as 2019.');
    const fields = {
      name: called, serial: plate.trim() || null, make: make.trim() || null, model: model.trim() || null,
      spec: {
        role: 'vehicle', type, manufactured: year.trim(),
        ...(kind.length ? { length: length.trim() } : {}),
      },
    };
    return write(async () => {
      if (!vehicle) {
        const { role: _, type: __, ...spec } = fields.spec;
        return onSaved(await createVehicle({ ...fields, type, spec }));
      }
      const saved = await updateThing(vehicle.id, fields);
      if (hasOwnPlace(vehicle) && called !== vehicle.name) await renameProperty(vehicle.propertyId, called);
      return onSaved(saved);
    });
  }

  return (
    <Sheet
      visible={visible}
      title={vehicle ? 'Change the details' : type === 'other' ? 'Add something else' : `Add a ${kind.label.toLowerCase()}`}
      onClose={onClose}
      footer={<PrimaryButton label="Save" busy={busy} onPress={save} />}
    >
      {said}
      {types.length > 0 ? (
        <View style={styles.chips}>
          {types.map((one) => <Chip key={one} label={VEHICLES[one].label} on={one === type} onPress={() => setType(one)} />)}
        </View>
      ) : null}
      <FieldBox label="Name" value={name} onChange={setName} maxLength={60} />
      <FieldBox label={`${kind.idLabel} (optional)`} value={plate} onChange={setPlate} maxLength={60} />
      <FieldBox label="Make (optional)" value={make} onChange={setMake} maxLength={60} />
      <FieldBox label="Model (optional)" value={model} onChange={setModel} maxLength={60} />
      <FieldBox label="Year (optional)" value={year} onChange={setYear} maxLength={4} />
      {kind.length ? <FieldBox label="Length (optional)" value={length} onChange={setLength} maxLength={40} /> : null}
      {vehicle ? null : <Text style={styles.hint}>{'It goes on your account. Only you see it until you invite somebody.'}</Text>}
    </Sheet>
  );
}

/** A part or a piece of gear: its name, and the model somebody rebuys it by. */
export function PartSheet({ visible, vehicle, onClose, onSaved }: {
  visible: boolean; vehicle: Thing; onClose: () => void; onSaved: (saved: Thing) => void;
}) {
  const [name, setName] = useState('');
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const { busy, setProblem, write, said } = useWrite(visible);
  useEffect(() => {
    if (!visible) return;
    setName('');
    setMake('');
    setModel('');
  }, [visible]);
  function save() {
    if (!name.trim()) return setProblem('Enter a name.');
    return write(async () => onSaved(await createThing({
      propertyId: vehicle.propertyId, kind: 'appliance', room: null, name: name.trim(),
      make: make.trim() || null, model: model.trim() || null, spec: { vehicle: vehicle.id },
    })));
  }
  return (
    <Sheet
      visible={visible}
      title="Add a part"
      onClose={onClose}
      footer={<PrimaryButton label="Save" busy={busy} onPress={save} />}
    >
      {said}
      <FieldBox label="Name" value={name} onChange={setName} maxLength={80} autoFocus />
      <FieldBox label="Make (optional)" value={make} onChange={setMake} maxLength={60} />
      <FieldBox label="Model or size (optional)" value={model} onChange={setModel} maxLength={60} />
    </Sheet>
  );
}

const REPEATS = [90, 180, 365, 4 * 365];

/** One date: when, and how often it comes round. */
export function VehicleDateSheet({ date, vehicle, finishLabel, onFinish, onClose, onSave, onClear }: {
  /** The one being set, or null while closed. */
  date: VehicleDate | null;
  vehicle: Thing;
  finishLabel: string;
  onFinish: () => void;
  onClose: () => void;
  onSave: (day: string, days: number) => Promise<void>;
  onClear: () => Promise<void>;
}) {
  const visible = date !== null;
  const [when, setWhen] = useState('');
  const [days, setDays] = useState(365);
  const { busy, setProblem, write, said } = useWrite(visible);
  useEffect(() => {
    if (!date) return;
    setWhen(date.job?.dueAt ? formatDayFirst(dayKey(date.job.dueAt)) : '');
    setDays(date.job?.repeatDays ?? date.days);
    // Set up once per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  function save() {
    const day = parseLooseDate(when.trim());
    if (!day) return setProblem('Enter the date, such as 14/12/2027.');
    return write(() => onSave(day, days));
  }
  const choices = REPEATS.includes(days) ? REPEATS : [...REPEATS, days].sort((a, b) => a - b);
  return (
    <Sheet
      visible={visible}
      title={date?.name ?? ''}
      subtitle={vehicle.name}
      onClose={onClose}
      footer={<PrimaryButton label="Save" busy={busy} onPress={save} />}
    >
      {said}
      <DateField label={date?.name === 'Insurance' ? 'Renews' : 'Next due'} value={when} onChangeValue={setWhen} />
      <Text style={styles.label}>How often</Text>
      <View style={styles.chips}>
        {choices.map((one) => (
          <Chip key={one} label={`Every ${describeCycle(one)}`} on={one === days} onPress={() => setDays(one)} />
        ))}
      </View>
      {date?.job ? (
        <View>
          <LinkButton label={finishLabel} onPress={onFinish} />
          <LinkButton label="Remove this date" colour={Colors.danger} onPress={() => { void write(onClear); }} />
        </View>
      ) : null}
    </Sheet>
  );
}

/** Its kind, for a sheet that opens before there is one. */
export const formType = (vehicle: Thing | null, adding: VehicleType | null): VehicleType => (
  vehicle ? typeOf(vehicle) : adding ?? 'car'
);

const styles = StyleSheet.create({
  problem: { fontSize: Typography.subhead, lineHeight: 20, color: Colors.danger },
  hint: { fontSize: Typography.subhead, lineHeight: 20, color: Colors.textMuted },
  label: { fontSize: 14, lineHeight: 19, fontWeight: Typography.semibold, color: Colors.textPrimary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
