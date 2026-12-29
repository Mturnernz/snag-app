import {
  areaWord, catalogueSuggestions, createHousehold, getMyProperties, houseRooms, roomsToOffer,
  suggestionsForRoom, wholePlace,
} from '@snag/supabase-queries';
import { PLACE_AREAS } from '../types';

// A vehicle and a boat are places like a home, and must not be furnished like
// one: no Kitchen offered, no oven suggested, no paint for walls they haven't got.

describe('a vehicle or a boat', () => {
  it('starts with the areas the server seeds, and offers the rest', () => {
    expect(PLACE_AREAS.vehicle.slice(0, 3).map((a) => a.name)).toEqual(['Engine', 'Interior', 'Exterior']);
    expect(PLACE_AREAS.boat.slice(0, 4).map((a) => a.name)).toEqual(['Engine', 'Cabin', 'Deck', 'Hull']);
    expect(roomsToOffer(['Engine', 'Cabin', 'Deck', 'Hull'], 'boat')).toContain('Trailer');
    expect(roomsToOffer([], 'vehicle')).not.toContain('Kitchen');
  });

  it('suggests its own things only, and nothing for an area it does not know', () => {
    expect(suggestionsForRoom('Deck', 'boat').map((s) => s.name)).toEqual(['Anchor winch']);
    expect(suggestionsForRoom('Canopy', 'vehicle')).toEqual([]);
    expect(suggestionsForRoom('Conservatory')).toEqual([{ name: 'Paint', kind: 'finish' }]);
    expect(catalogueSuggestions('boat').map((s) => s.name)).not.toContain('Oven');
  });

  it('still draws an area with nothing in it and nothing to suggest', () => {
    expect(houseRooms(['Canopy'], [], [], 'vehicle').map((r) => r.name)).toEqual(['Canopy']);
    expect(houseRooms(['Elsewhere'], [], [])).toEqual([]);
  });

  it('is worded for what it is', () => {
    expect([wholePlace(), wholePlace('boat')]).toEqual(['Whole house', 'Whole boat']);
    expect([areaWord(), areaWord('vehicle')]).toEqual(['room', 'area']);
  });
});

describe('against a database that has not got the kind yet', () => {
  it('reads the places without it, as homes, rather than reading none', async () => {
    const order = jest.fn()
      .mockResolvedValueOnce({ data: null, error: { code: '42703', message: 'column properties.kind does not exist' } })
      .mockResolvedValueOnce({ data: [{ id: 'p', household_id: 'h', name: 'Home' }], error: null });
    const select = jest.fn(() => ({ order }));
    const client = { from: () => ({ select }) } as any;

    expect(await getMyProperties(client)).toMatchObject([{ id: 'p', kind: 'home' }]);
    expect(select).toHaveBeenCalledTimes(2);
  });

  it('sends a kind only for something that is not a home', async () => {
    const rpc = jest.fn().mockResolvedValue({ data: { id: 'h', name: 'x' }, error: null });
    await createHousehold({ rpc } as any, 'Bach', 'Bach');
    expect(rpc).toHaveBeenLastCalledWith('create_household', { p_name: 'Bach', p_property_name: 'Bach' });
    await createHousehold({ rpc } as any, 'Ute', 'Ute', 'vehicle');
    expect(rpc).toHaveBeenLastCalledWith('create_household', { p_name: 'Ute', p_property_name: 'Ute', p_kind: 'vehicle' });
  });
});
