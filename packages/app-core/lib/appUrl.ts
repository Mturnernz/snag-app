import { appConfig } from '../config';

/**
 * Where this app lives on the web.
 *
 * Each app is its own Expo web export on its own Netlify site, so this is the
 * app's own address and never another one's. It goes into invite links and QR
 * codes, which outlive a deploy: an address that changes has to keep resolving.
 */
export function appUrl(): string {
  return appConfig().url;
}

// The other host — `apps/web`. Used for the one thing this app deliberately
// hands off to a web page: setting a new password.
//
// Note this does not contradict the warning above. That is about `/go`, which
// sends people *here* because the portal already refused them. A reset link is
// the opposite case: it has to open in whatever browser the mail client hands
// it to, so it needs a plain web page, and `/reset-password` sits outside the
// portal's auth gate precisely so a worker can finish a reset there.
export const PORTAL_URL = 'https://www.snaghq.co.nz';
