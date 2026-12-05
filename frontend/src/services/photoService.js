import { firebaseStorage, isFirebaseConfigured } from '../config/firebase';
import { ref, uploadBytesResumable, getDownloadURL, deleteObject } from 'firebase/storage';
import { v4 as uuidv4 } from 'uuid';

/**
 * Allowed image types for profile photos
 */
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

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
export function validatePhotoFile(file) {
  if (!file) {
    return { valid: false, error: 'No file selected' };
  }

  if (!ALLOWED_TYPES.includes(file.type)) {
    return { valid: false, error: 'Invalid file type. Allowed: JPEG, PNG, WebP' };
  }

  if (file.size > MAX_FILE_SIZE) {
    return { valid: false, error: 'File size exceeds 5MB limit' };
  }

  return { valid: true };
}

/**
 * Upload profile photo to Firebase Storage
 * @param {File} file - The photo file
 * @param {string} userId - The user ID
 * @param {string} role - The user role
 * @param {Function} onProgress - Progress callback (0-100)
 * @returns {Promise<{ downloadURL: string, path: string, publicId: string }>}
 */
export async function uploadProfilePhoto(file, userId, role, onProgress) {
  if (!isFirebaseConfigured || !window.firebaseStorage) {
    throw new Error('Firebase Storage is not configured');
  }

  const validation = validatePhotoFile(file);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const path = generatePhotoPath(window.currentUser?.id || userId, role, file.name);
  const storageRef = ref(window.firebaseStorage, path);

  return new Promise((resolve, reject) => {
    const uploadTask = uploadBytesResumable(ref(window.firebaseStorage, path), file);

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
  if (!isFirebaseConfigured || !window.firebaseStorage) {
    console.warn('[PhotoService] Firebase Storage not configured, skipping delete');
    return false;
  }

  if (!photoPath) return false;

  try {
    const photoRef = ref(window.firebaseStorage, photoPath);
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