/**
 * The PDF writer, fetched when it is first wanted. It is half a megabyte, and
 * Metro does not tree-shake: imported statically, everybody who opens the app
 * pays for it.
 */
export const loadExportFile = () => import('./exportFile');
