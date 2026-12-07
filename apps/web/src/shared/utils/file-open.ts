/** Types a browser renders without running document scripts; anything else (Office, SVG, HTML…) is only downloaded. */
const PREVIEW_TYPES = new Set(['application/pdf', 'image/png', 'image/jpeg']);
const PREVIEW_NAME = /\.(pdf|png|jpe?g)$/i;

export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Opens a PDF/image in a new tab, otherwise downloads it (UAT R05). `load` goes through the authenticated API, so access
 * checks are unchanged. The tab opens synchronously on the click (popup blockers) and only shows the file when the
 * server's media type is previewable; the name only predicts it.
 */
export async function openFile(name: string, load: () => Promise<Blob>) {
  const tab = PREVIEW_NAME.test(name) ? window.open('', '_blank') : null;
  try {
    const blob = await load();
    if (tab && !tab.closed && PREVIEW_TYPES.has(blob.type)) {
      tab.opener = null;
      const url = URL.createObjectURL(blob);
      tab.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      return;
    }
    tab?.close();
    saveBlob(blob, name);
  } catch (error) {
    tab?.close();
    throw error;
  }
}

export async function downloadFile(name: string, load: () => Promise<Blob>) {
  saveBlob(await load(), name);
}
