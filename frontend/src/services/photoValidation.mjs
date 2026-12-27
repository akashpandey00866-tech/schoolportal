export const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_FILE_SIZE = 5 * 1024 * 1024;
const extensions = { 'image/jpeg': ['jpg', 'jpeg'], 'image/png': ['png'], 'image/webp': ['webp'] };

export function validatePhotoFile(file) {
  if (!file) return { valid: false, error: 'No file selected' };
  if (!ALLOWED_TYPES.includes(file.type)) return { valid: false, error: 'Invalid file type. Allowed: JPEG, PNG, WebP' };
  const extension = String(file.name || '').split('.').pop().toLowerCase();
  if (!extensions[file.type].includes(extension)) return { valid: false, error: 'File extension must match its image type.' };
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > MAX_FILE_SIZE) return { valid: false, error: 'Image must be non-empty and at most 5MB.' };
  return { valid: true };
}

export async function validatePhotoContents(file) {
  const basic = validatePhotoFile(file);
  if (!basic.valid) return basic;
  try {
    const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const jpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    const png = bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte);
    const webp = bytes.length >= 12 && [82, 73, 70, 70, 87, 69, 66, 80].every((byte, index) => bytes[[0, 1, 2, 3, 8, 9, 10, 11][index]] === byte);
    if ((file.type === 'image/jpeg' && jpeg) || (file.type === 'image/png' && png) || (file.type === 'image/webp' && webp)) return { valid: true };
  } catch { /* Invalid or unreadable files are rejected. */ }
  return { valid: false, error: 'Image contents do not match the selected file type.' };
}
