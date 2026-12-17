const { invalidateCache, invalidateUserCache, invalidateRoleCache, clearCache, getCacheStats, escapeRegExp } = require('../middleware/responseCacheMiddleware');
const { publicErrorMessage } = require('../utils/errorResponse');

/**
 * Get cache statistics
 */
async function getCacheStatsHandler(req, res) {
  try {
    const stats = getCacheStats();
    return res.json({ success: true, data: stats });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

/**
 * Clear all cache
 */
async function clearAllCache(req, res) {
  try {
    clearCache();
    return res.json({ success: true, message: 'All cache cleared' });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

/**
 * Invalidate cache by pattern
 */
async function invalidateCacheByPattern(req, res) {
  try {
    const { pattern } = req.body;
    if (!pattern) {
      return res.status(400).json({ success: false, message: 'Pattern is required' });
    }
    invalidateCache(pattern);
    return res.json({ success: true, message: `Cache invalidated for pattern: ${pattern}` });
  } catch (error) {
    if (error.errorCode === 'INVALID_CACHE_PATTERN') {
      return res.status(400).json({ success: false, message: publicErrorMessage(error), errorCode: error.errorCode });
    }
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

/**
 * Invalidate user-specific cache
 */
async function invalidateUserCacheHandler(req, res) {
  try {
    const { userId } = req.body;
    if (!userId) {
      return res.status(400).json({ success: false, message: 'User ID is required' });
    }
    invalidateUserCache(userId);
    return res.json({ success: true, message: `Cache invalidated for user: ${userId}` });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

/**
 * Invalidate role-specific cache
 */
async function invalidateRoleCacheHandler(req, res) {
  try {
    const { role } = req.body;
    if (!role) {
      return res.status(400).json({ success: false, message: 'Role is required' });
    }
    invalidateRoleCache(role);
    return res.json({ success: true, message: `Cache invalidated for role: ${role}` });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

/**
 * Invalidate dashboard cache
 */
async function invalidateDashboardCache(req, res) {
  try {
    invalidateCache('dashboard');
    return res.json({ success: true, message: 'Dashboard cache invalidated' });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

/**
 * Invalidate student cache
 */
async function invalidateStudentCache(req, res) {
  try {
    const { studentId } = req.body;
    if (studentId) {
      invalidateCache(`students.*${escapeRegExp(studentId)}`);
    }
    invalidateCache('students');
    return res.json({ success: true, message: 'Student cache invalidated' });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

/**
 * Invalidate teacher cache
 */
async function invalidateTeacherCache(req, res) {
  try {
    const { teacherId } = req.body;
    if (teacherId) {
      invalidateCache(`teachers.*${escapeRegExp(teacherId)}`);
    }
    invalidateCache('teachers');
    return res.json({ success: true, message: 'Teacher cache invalidated' });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

/**
 * Invalidate fee cache
 */
async function invalidateFeeCache(req, res) {
  try {
    invalidateCache('fees');
    invalidateCache('accounts');
    return res.json({ success: true, message: 'Fee cache invalidated' });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

/**
 * Invalidate attendance cache
 */
async function invalidateAttendanceCache(req, res) {
  try {
    invalidateCache('attendance');
    return res.json({ success: true, message: 'Attendance cache invalidated' });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

/**
 * Invalidate result cache
 */
async function invalidateResultCache(req, res) {
  try {
    invalidateCache('results');
    return res.json({ success: true, message: 'Result cache invalidated' });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

/**
 * Invalidate academic data cache (classes, sections, subjects, sessions)
 */
async function invalidateAcademicCache(req, res) {
  try {
    invalidateCache('classes');
    invalidateCache('sections');
    invalidateCache('subjects');
    invalidateCache('sessions');
    invalidateCache('examinations');
    return res.json({ success: true, message: 'Academic data cache invalidated' });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

module.exports = {
  getCacheStatsHandler,
  clearAllCache,
  invalidateCacheByPattern,
  invalidateUserCacheHandler,
  invalidateRoleCacheHandler,
  invalidateDashboardCache,
  invalidateStudentCache,
  invalidateTeacherCache,
  invalidateFeeCache,
  invalidateAttendanceCache,
  invalidateResultCache,
  invalidateAcademicCache,
};