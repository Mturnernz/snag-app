import { LinkingOptions } from '@react-navigation/native';
import { RootStackParamList } from '../types';
import { config } from '../appConfig';

/**
 * `/projects/:id` is the link somebody sends. It had this path in the app this
 * one came out of, whose old address redirects here with the path kept, so a
 * link sent before the move still opens the page.
 *
 * `/` is deliberately unmapped: an unmatched URL leaves the tab navigator on
 * its `initialRouteName`.
 */
export const linking: LinkingOptions<RootStackParamList> = {
  prefixes: [`${config.scheme}://`, config.url],
  config: {
    screens: {
      Main: { screens: { Profile: 'you' } },
      ProjectDetail: 'projects/:projectId',
      Household: 'household',
    },
  },
};
