/**
 * Whether the app offers a home its email address for documents. On only when
 * `EXPO_PUBLIC_DOCUMENT_EMAIL` is exactly `on`, because it needs the migration
 * `20261230090000` applied and `inbound-bill` deployed first: before both, the
 * address could not be made, or mail to it would go nowhere.
 */
export const documentEmailEnabled = (): boolean => process.env.EXPO_PUBLIC_DOCUMENT_EMAIL === 'on';
