import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { getThingsByRole } from '@snag/app-core/lib/supabase';

import { hasOwnPlace } from '../lib/vehicles';
import type { Thing } from '../types';

interface Vehicles {
  /** Every one, at every home this person is in. */
  vehicles: Thing[];
  /** The one being shown on Records and Documents, or null for a home. */
  vehicle: Thing | null;
  /** Shows a vehicle, and the home it is kept with. Null goes back to the home. */
  show: (vehicle: Thing | null) => void;
  reload: () => Promise<void>;
}

const VehiclesContext = createContext<Vehicles>({
  vehicles: [], vehicle: null, show: () => {}, reload: async () => {},
});

export function VehiclesProvider({ children }: { children: React.ReactNode }) {
  const { activeProperty, properties, setActiveProperty } = useHousehold();
  const [vehicles, setVehicles] = useState<Thing[]>([]);
  const [shown, setShown] = useState<Thing | null>(null);

  const seq = useRef(0);
  const reload = useCallback(async () => {
    const mine = ++seq.current;
    // Never fatal: without them the homes are still there.
    const rows = await getThingsByRole('vehicle').catch(() => null);
    if (rows && mine === seq.current) setVehicles(rows);
  }, []);
  // One joined, added, left or renamed on another page is a change to the places.
  const places = properties.map((one) => `${one.id} ${one.name}`).join('\n');
  useEffect(() => { void reload(); }, [reload, places]);

  const show = useCallback((next: Thing | null) => {
    setShown(next);
    if (next) setActiveProperty(next.propertyId);
  }, [setActiveProperty]);

  // Moving to another home, from any page, leaves the vehicle behind.
  // A place that is a vehicle's own has nothing else to show.
  const own = activeProperty
    ? [...vehicles, ...(shown ? [shown] : [])].find((one) => hasOwnPlace(one) && one.propertyId === activeProperty.id)
    : undefined;
  const vehicle = own ?? (shown && shown.propertyId === activeProperty?.id
    ? vehicles.find((one) => one.id === shown.id) ?? shown
    : null);

  const value = useMemo(() => ({ vehicles, vehicle, show, reload }), [vehicles, vehicle, show, reload]);
  return <VehiclesContext.Provider value={value}>{children}</VehiclesContext.Provider>;
}

export const useVehicles = () => useContext(VehiclesContext);
