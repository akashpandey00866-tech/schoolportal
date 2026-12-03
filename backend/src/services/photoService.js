const admin = require('firebase-admin');
const config = require('../config/env');
const { isUsingLiveFirebase } = require('../config/firebase');

/**
 * Delete a file from Firebase Storage
 * @param {string} photoPath - The storage path
 * @returns {Promise<boolean>}
 */
async function deleteFromStorage(photoPath) {
  if (!photoPath) return false;

  if (!isUsingLiveFirebase()) {
    console.warn('[PhotoService] Firebase not live, skipping storage delete');
    return false;
  }

  try {
    const bucket = admin.storage().bucket();
    const file = bucket.file(photoPath);
    await file.delete();
    return true;
  } catch (error) {
    console.error('[PhotoService] Storage delete failed:', error);
    // Don't throw - photo might not exist
    return false;
  }
}

/**
 * Get a signed URL for uploading (if using signed URLs approach)
 * @param {string} destination - Destination path
 * @returns {Promise<string>}
 */
async function getUploadSignedUrl(destination) {
  if (!isUsingLiveFirebase()) {
    return null;
  }

  const bucket = admin.storage().bucket();
  const file = bucket.file(destination);
  const [url] = await file.getSignedUrl({
    version: 'v4',
    action: 'write',
    expires: Date.now() + 15 * 60 * 1000, // 15 minutes
    contentType: 'image/*',
  });
  return url;
}

/**
 * Get a signed URL for downloading/viewing
 * @param {string} photoPath - The storage path
 * @returns {Promise<string>}
 */
async function getDownloadSignedUrl(photoPath) {
  if (!isUsingLiveFirebase() || !photoPath) {
    return null;
  }

  try {
    const bucket = admin.storage().bucket();
    const file = bucket.file(photoPath);
    const [url] = await file.getSignedUrl({
      version: 'v4',
      action: 'read',
      expires: Date.now() + 60 * 60 * 1000, // 1 hour
    });
    return url;
  } catch (error) {
    console.error('[PhotoService] Get signed URL failed:', error);
    return null;
  }
}

module.exports = {
  deleteFromStorage,
  getUploadSignedUrl,
  getDownloadSignedUrl,
};