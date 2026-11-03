const express = require('express');
const router = express.Router();
const settingsController = require('../controllers/settingsController');
const authenticate = require('../middleware/authMiddleware');
const { requireAdmin } = require('../middleware/roleMiddleware');

// Get settings can be viewed by all authenticated users
router.get('/', authenticate, settingsController.getSettings);

// Update settings restricted to Admin
router.put('/', authenticate, requireAdmin, settingsController.updateSettings);

module.exports = router;
