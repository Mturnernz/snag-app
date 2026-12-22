import { LinkingOptions } from '@react-navigation/native';
import { RootStackParamList } from '../types';
import { config } from '../appConfig';

/**
 * `/things/:id` and `/upkeep/:id` are what somebody sends, and what the other
 * apps link to (`packages/integrations/links.ts`). A room is not: nobody sends
 * one. `/` is deliberately unmapped, so an unmatched URL lands on the House tab.
 */
export const linking: LinkingOptions<RootStackParamList> = {
  prefixes: [`${config.scheme}://`, config.url],
  config: {
    screens: {
      Main: { screens: { Upkeep: 'upkeep', Schedule: 'schedule', Profile: 'you' } },
      ThingDetail: 'things/:thingId',
      UpkeepDetail: 'upkeep/:snagId',
      Household: 'household',
    },
  },
};
