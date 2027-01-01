import * as exportFile from './exportFile';

/** The PDF writer. On a phone build, and in jest, it is simply there. */
export const loadExportFile = async () => exportFile;
