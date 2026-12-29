import { showAlert } from '@snag/app-core/lib/alert';
import { openUrl } from '@snag/app-core/lib/openUrl';
import { getFileUrl } from '@snag/app-core/lib/supabase';

/** Opened in a tab of its own: the page's security policy blocks an inline PDF. */
export async function openFile(path: string): Promise<void> {
  const url = await getFileUrl(path);
  if (!url) {
    showAlert("Couldn't open that", 'Check your connection and try again.');
    return;
  }
  openUrl(url);
}
