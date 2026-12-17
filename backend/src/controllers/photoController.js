const { isMongoConnected } = require('../config/database');
const { publicErrorMessage } = require('../utils/errorResponse');
const { User } = require('../models/User');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const { recordAudit } = require('../services/auditService');
const { deleteFromStorage } = require('../services/photoService');

const SAFE_PHOTO_FILENAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,255}$/;

// Return an owned canonical object path, or null. Legacy records containing
// only a filename are resolved under the authenticated user's own prefix.
function resolveOwnedPhoto(user, storedPath, publicId) {
  const userId = String(user?._id || user?.id || '').trim();
  const role = String(user?.role || '').trim();
  if (!userId || !role) return null;

  const prefix = `profile-photos/${role}/${userId}/`;
  const rawPath = String(storedPath || '').trim();
  const rawPublicId = String(publicId || '').trim();
  const candidate = rawPath || (rawPublicId.includes('/') ? rawPublicId : `${prefix}${rawPublicId}`);

  if (
    !candidate ||
    candidate.length > 512 ||
    candidate.includes('\\') ||
    candidate.includes('%') ||
    candidate.includes('\0') ||
    candidate.split('/').includes('..') ||
    !candidate.startsWith(prefix)
  ) {
    return null;
  }

  const fileName = candidate.slice(prefix.length);
  if (!SAFE_PHOTO_FILENAME.test(fileName) || fileName.includes('..')) return null;
  if (rawPublicId && !rawPublicId.includes('/') && rawPublicId !== fileName) return null;

  return { path: candidate, fileName };
}

/**
 * Update user's profile photo URL
 * @param {Object} req - Request object
 * @param {Object} res - Response object
 */
async function updateProfilePhoto(req, res) {
  try {
    const user = req.user;
    const { photoUrl, photoPublicId, photoPath } = req.body;

    // photoUrl can be empty in emulator mode; photoPublicId is required
    if (!photoPublicId) {
      return res.status(400).json({ success: false, message: 'photoPublicId is required' });
    }
    const ownedPhoto = resolveOwnedPhoto(user, photoPath, photoPublicId);
    if (!ownedPhoto) {
      return res.status(403).json({
        success: false,
        message: 'Photo path must belong to the authenticated user.',
        errorCode: 'INVALID_PHOTO_PATH',
      });
    }

    let updatedUser = null;

    if (isMongoConnected()) {
      const updateData = {
        photoPublicId: ownedPhoto.fileName,
        photoPath: ownedPhoto.path,
        updatedAt: new Date()
      };
      // Only update photoUrl if provided (non-empty)
      if (photoUrl) {
        updateData.photoUrl = photoUrl;
      }
      const doc = await User.findByIdAndUpdate(
        user._id,
        { $set: updateData },
        { new: true }
      );
      if (!doc) return res.status(404).json({ success: false, message: 'User not found' });
      updatedUser = doc.toJSON();
    } else {
      // For local mode, we'd need to implement Firestore update
      return res.status(503).json({ success: false, message: 'Photo update not supported in local mode' });
    }

    await recordAudit(req, {
      action: 'UPDATE_PROFILE_PHOTO',
      module: 'users',
      entityType: 'user',
      entityId: user.id,
      recordReference: user.email,
      newValues: { photoUrl: photoUrl || '', photoPublicId: photoPublicId || '' },
    });

    return res.json({
      success: true,
      message: 'Profile photo updated successfully',
      data: updatedUser
    });
  } catch (error) {
    console.error('[PhotoController] Update photo error:', error);
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

/**
 * Delete user's profile photo
 * @param {Object} req - Request object
 * @param {Object} res - Response object
 */
async function deleteProfilePhoto(req, res) {
  try {
    const user = req.user;
    if (!isMongoConnected()) {
      return res.status(503).json({ success: false, message: 'Photo delete not supported in local mode' });
    }

    // Never accept a storage path from the request body. Read the current
    // authoritative user record and delete only its validated owned path.
    const doc = await User.findById(user._id);
    if (!doc) return res.status(404).json({ success: false, message: 'User not found' });
    if (!doc.photoPath && !doc.photoPublicId) {
      return res.status(400).json({ success: false, message: 'No photo to delete' });
    }

    const ownedPhoto = resolveOwnedPhoto(doc, doc.photoPath, doc.photoPublicId);
    if (!ownedPhoto) {
      return res.status(403).json({
        success: false,
        message: 'Stored photo path is outside the authenticated user\'s allowed area.',
        errorCode: 'INVALID_PHOTO_PATH',
      });
    }

    await deleteFromStorage(ownedPhoto.path);
    doc.photoUrl = '';
    doc.photoPublicId = '';
    doc.photoPath = '';
    doc.updatedAt = new Date();
    await doc.save();
    const updatedUser = doc.toJSON();

    await recordAudit(req, {
      action: 'DELETE_PROFILE_PHOTO',
      module: 'users',
      entityType: 'user',
      entityId: user.id,
      recordReference: user.email,
      newValues: { photoUrl: '', photoPublicId: '', photoPath: '' },
    });

    return res.json({
      success: true,
      message: 'Profile photo deleted successfully',
      data: updatedUser
    });
  } catch (error) {
    console.error('[PhotoController] Delete photo error:', error);
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

/**
 * Get user's current profile photo info
 * @param {Object} req - Request object
 * @param {Object} res - Response object
 */
async function getProfilePhoto(req, res) {
  try {
    const user = req.user;

    return res.json({
      success: true,
      data: {
        photoUrl: user.photoUrl || null,
        photoPublicId: user.photoPublicId || null
      }
    });
  } catch (error) {
    console.error('[PhotoController] Get photo error:', error);
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

module.exports = {
  updateProfilePhoto,
  deleteProfilePhoto,
  getProfilePhoto,
};