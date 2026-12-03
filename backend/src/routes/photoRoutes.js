const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { updateProfilePhoto, deleteProfilePhoto, getProfilePhoto } = require('../controllers/photoController');

router.use(authenticate);

router.get('/me/photo', getProfilePhoto);
router.put('/me/photo', updateProfilePhoto);
router.delete('/me/photo', deleteProfilePhoto);

module.exports = router;