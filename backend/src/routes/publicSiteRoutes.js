const express = require('express');
const { getPublicSite, createAdmissionInquiry } = require('../controllers/publicSiteController');
const { listAnnouncements } = require('../controllers/publicAnnouncementController');
const router = express.Router();

router.get('/', getPublicSite);
router.get('/announcements', listAnnouncements);
router.post('/admissions', createAdmissionInquiry);

module.exports = router;
