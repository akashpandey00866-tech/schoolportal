const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { requireSuperAdmin } = require('../middleware/roleMiddleware');
const cacheController = require('../controllers/cacheController');

// All cache routes require authentication and super_admin role
router.use(authenticate);
router.use(requireSuperAdmin);

// Get cache statistics
router.get('/stats', cacheController.getCacheStatsHandler);

// Clear all cache
router.post('/clear', cacheController.clearAllCache);

// Invalidate cache by pattern
router.post('/invalidate/pattern', cacheController.invalidateCacheByPattern);

// Invalidate user-specific cache
router.post('/invalidate/user', cacheController.invalidateUserCacheHandler);

// Invalidate role-specific cache
router.post('/invalidate/role', cacheController.invalidateRoleCacheHandler);

// Invalidate dashboard cache
router.post('/invalidate/dashboard', cacheController.invalidateDashboardCache);

// Invalidate student cache
router.post('/invalidate/students', cacheController.invalidateStudentCache);

// Invalidate teacher cache
router.post('/invalidate/teachers', cacheController.invalidateTeacherCache);

// Invalidate fee cache
router.post('/invalidate/fees', cacheController.invalidateFeeCache);

// Invalidate attendance cache
router.post('/invalidate/attendance', cacheController.invalidateAttendanceCache);

// Invalidate result cache
router.post('/invalidate/results', cacheController.invalidateResultCache);

// Invalidate academic data cache
router.post('/invalidate/academic', cacheController.invalidateAcademicCache);

module.exports = router;