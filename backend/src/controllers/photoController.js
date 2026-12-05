const { isMongoConnected } = require('../config/database');
const { User } = require('../models/User');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const { recordAudit } = require('../services/auditService');
const { deleteFromStorage } = require('../services/photoService');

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

    let updatedUser = null;

    if (isMongoConnected()) {
      const updateData = {
        photoPublicId: photoPublicId || '',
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
    return res.status(500).json({ success: false, message: error.message });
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
    const { photoPath } = req.body;

    if (!photoPath && !user.photoPublicId) {
      return res.status(400).json({ success: false, message: 'No photo to delete' });
    }

    // Delete from Firebase Storage
    if (photoPath) {
      await deleteFromStorage(photoPath);
    } else if (user.photoPublicId) {
      await deleteFromStorage(user.photoPublicId);
    }

    // Update MongoDB
    let updatedUser = null;
    if (isMongoConnected()) {
      const doc = await User.findByIdAndUpdate(
        user._id,
        {
          $set: {
            photoUrl: '',
            photoPublicId: '',
            updatedAt: new Date()
          }
        },
        { new: true }
      );
      if (!doc) return res.status(404).json({ success: false, message: 'User not found' });
      updatedUser = doc.toJSON();
    } else {
      return res.status(503).json({ success: false, message: 'Photo delete not supported in local mode' });
    }

    await recordAudit(req, {
      action: 'DELETE_PROFILE_PHOTO',
      module: 'users',
      entityType: 'user',
      entityId: user.id,
      recordReference: user.email,
      newValues: { photoUrl: '', photoPublicId: '' },
    });

    return res.json({
      success: true,
      message: 'Profile photo deleted successfully',
      data: updatedUser
    });
  } catch (error) {
    console.error('[PhotoController] Delete photo error:', error);
    return res.status(500).json({ success: false, message: error.message });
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
    return res.status(500).json({ success: false, message: error.message });
  }
}

module.exports = {
  updateProfilePhoto,
  deleteProfilePhoto,
  getProfilePhoto,
};