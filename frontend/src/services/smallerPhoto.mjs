// Work on validated profile uploads only. Keep the original on unsupported
// browsers or when re-encoding would increase the transfer size.
export async function smallerPhoto(file) {
  if (file.size < 192 * 1024 || !globalThis.createImageBitmap) return file;
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1440 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.86));
    if (blob?.type !== 'image/webp' || !blob.size || blob.size >= file.size) return file;
    return new File([blob], 'profile.webp', { type:blob.type });
  } catch { return file; }
  finally { bitmap?.close(); }
}
