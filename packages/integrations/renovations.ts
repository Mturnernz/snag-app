import {
  createProject, deleteProject, getRenovation, getRenovationNames, getRenovationPapers, getRenovations,
  setDocumentProject, setInvoicePaid, updateProject,
} from '@snag/app-core/lib/supabase';

/**
 * Renovations in Snag Home (the owner's decision). They are Snag Projects' own
 * rows, so both apps read one total and an invoice added in either is in both.
 *
 * Not a seam: it is always on, and there is no build of Snag Home without it.
 */
export const renovations = {
  list: getRenovations,
  get: getRenovation,
  /** Every file on them, for the list of all documents. */
  papers: getRenovationPapers,
  /** Just enough to choose one. */
  names: getRenovationNames,
  create: createProject,
  update: updateProject,
  /** Answers with the files to delete. */
  remove: deleteProject,
  setDocument: setDocumentProject,
  setPaid: setInvoicePaid,
};
