import { LinkingOptions } from '@react-navigation/native';
import { RootStackParamList } from '../types';
import { config } from '../appConfig';

/**
 * `/things/:id`, `/upkeep/:id` and `/documents/:id` are what somebody sends, and
 * the first two are what the other apps link to (`packages/integrations/links.ts`). A room is not: nobody sends
 * one. `/` is deliberately unmapped, so an unmatched URL lands on Records.
 */
export const linking: LinkingOptions<RootStackParamList> = {
  prefixes: [`${config.scheme}://`, config.url],
  config: {
    // A page opened from a link has the app underneath it, so Back leads somewhere.
    initialRouteName: 'Main',
    screens: {
      Main: { screens: { Documents: 'documents' } },
      Upkeep: 'upkeep',
      Profile: 'you',
      Schedule: 'schedule',
      DocumentDetail: 'documents/:documentId',
      ThingDetail: 'things/:thingId',
      UpkeepDetail: 'upkeep/:snagId',
      Household: 'household',
    },
  },
};
