/**
 * The only place one Snag app may know about another.
 *
 * Issues, Home and Projects share an account, a household and one database, and
 * otherwise stand alone. Where they will one day meet is written down here and
 * nowhere else: where each app lives (`links.ts`), which meeting points are
 * switched on (`seams.ts`), and what each one can do (`ports.ts`).
 *
 * To connect two apps: turn the seam on in both builds, and the controls that
 * ask for it appear. Nothing has to be migrated, because the rows that join a
 * job to an item, or an item to a renovation, never stopped being kept.
 */
export * from './links';
export * from './seams';
export * from './ports';
export * from './renovations';
