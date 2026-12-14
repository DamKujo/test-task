/** Opens the browser's save dialog (or saves straight away, depending on its settings). */
export function saveFile(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  // Revoke after the click has been handled, so the browser has started reading the Blob.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
