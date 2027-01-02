import { firebaseStorage, isFirebaseConfigured } from '../config/firebase';
import { ref, uploadBytesResumable, getDownloadURL, deleteObject } from 'firebase/storage';
import { v4 as uuidv4 } from 'uuid';
import { ALLOWED_TYPES, MAX_FILE_SIZE, validatePhotoFile, validatePhotoContents } from './photoValidation.mjs';

/**
 * Allowed image types for profile photos
 */

/**
 * Generate a unique file path for profile photos
 * @param {string} userId - The user ID
 * @param {string} role - The user role (student, teacher, admin, etc.)
 * @param {string} originalName - Original file name
 * @returns {string} - Unique storage path
 */
export function generatePhotoPath(userId, role, originalName) {
  const ext = originalName.split('.').pop().toLowerCase();
  const uniqueId = uuidv4();
  const timestamp = Date.now();
  return `profile-photos/${role}/${userId}/${timestamp}-${uniqueId}.${ext}`;
}

/**
 * Validate file type and size
 * @param {File} file - The file to validate
 * @returns {{ valid: boolean, error?: string }}
 */
export { validatePhotoFile };

/**
 * Upload profile photo to Firebase Storage
 * @param {File} file - The photo file
 * @param {string} userId - The user ID
 * @param {string} role - The user role
 * @param {Function} onProgress - Progress callback (0-100)
 * @returns {Promise<{ downloadURL: string, path: string, publicId: string }>}
 */
export async function uploadProfilePhoto(file, userId, role, onProgress) {
  if (!isFirebaseConfigured || !firebaseStorage) {
    throw new Error('Firebase Storage is not configured');
  }

  const validation = await validatePhotoContents(file);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  if (!/^[a-zA-Z0-9_-]+$/.test(userId) || !/^[a-z_]+$/.test(role)) throw new Error('Invalid photo destination');
  if (globalThis.createImageBitmap) {
    let decoded;
    try {
      decoded=await createImageBitmap(file);
      if (!decoded.width || !decoded.height || decoded.width*decoded.height>32000000) throw new Error();
    } catch { throw new Error('Choose a readable photo up to 32 megapixels.'); }
    finally { decoded?.close(); }
  }
  const optimizer = await import('./smallerPhoto.mjs').catch(()=>null);
  if (optimizer) file = await optimizer.smallerPhoto(file);
  const path = generatePhotoPath(userId, role, file.name);
  const storageRef = ref(firebaseStorage, path);

  return new Promise((resolve, reject) => {
    const uploadTask = uploadBytesResumable(storageRef, file);

    uploadTask.on('state_changed',
      (snapshot) => {
        const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
        if (onProgress) onProgress(Math.round(progress));
      },
      (error) => {
        console.error('[PhotoService] Upload failed:', error);
        reject(new Error(`Upload failed: ${error.message}`));
      },
      async () => {
        try {
          const downloadURL = await getDownloadURL(uploadTask.snapshot.ref);
          
          // Check if we're using the Firebase Storage emulator (localhost URLs)
          // If so, don't store the download URL to avoid mixed content issues
          const isEmulator = downloadURL.startsWith('http://localhost:') || downloadURL.startsWith('http://127.0.0.1:');
          
          resolve({
            downloadURL: isEmulator ? '' : downloadURL,
            path: uploadTask.snapshot.ref.fullPath,
            publicId: uploadTask.snapshot.ref.name
          });
        } catch (err) {
          reject(new Error(`Failed to get download URL: ${err.message}`));
        }
      }
    );
  });
}

/**
 * Delete profile photo from Firebase Storage
 * @param {string} photoPath - The storage path of the photo
 * @returns {Promise<boolean>}
 */
export async function deleteProfilePhoto(photoPath) {
  if (!isFirebaseConfigured || !firebaseStorage) {
    console.warn('[PhotoService] Firebase Storage not configured, skipping delete');
    return false;
  }

  if (!photoPath) return false;

  try {
    const photoRef = ref(firebaseStorage, photoPath);
    await deleteObject(photoRef);
    return true;
  } catch (error) {
    console.error('[PhotoService] Delete failed:', error);
    // Don't throw - photo might not exist
    return false;
  }
}

/**
 * Get a preview URL for a file before upload
 * @param {File} file - The file to preview
 * @returns {Promise<string>} - Object URL for preview
 */
export function createPreviewURL(file) {
  return URL.createObjectURL(file);
}

/**
 * Revoke a preview URL to free memory
 * @param {string} url - The object URL to revoke
 */
export function revokePreviewURL(url) {
  URL.revokeObjectURL(url);
}

export { ALLOWED_TYPES, MAX_FILE_SIZE };
