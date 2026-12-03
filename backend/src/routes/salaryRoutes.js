const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { requireSensitiveFinance, requireAccountsAccess } = require('../middleware/roleMiddleware');
const { requirePortalAccess } = require('../middleware/portalMiddleware');
const {
  createSalaryRecord,
  getAllSalaryRecords,
  getSalaryById,
  getTeachersForSalary
} = require('../controllers/salaryController');

router.use(authenticate, requirePortalAccess('accounts'));

router.get('/teachers', requireSensitiveFinance, getTeachersForSalary);
router.get('/', requireSensitiveFinance, getAllSalaryRecords);
router.get('/:id', requireSensitiveFinance, getSalaryById);
router.post('/', requireSensitiveFinance, createSalaryRecord);

module.exports = router;

