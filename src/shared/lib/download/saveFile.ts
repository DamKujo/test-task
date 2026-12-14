const REVOKE_DELAY_MS = 10_000;

/** Opens the browser's save dialog (or saves straight away, depending on its settings). */
export function saveFile(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  // Some browsers (historically Firefox and Safari) keep reading the Blob after the click, so a
  // large ZIP needs the URL to live a while longer.
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
}
