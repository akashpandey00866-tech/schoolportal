const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { requireSensitiveFinance, requireAccountsAccess } = require('../middleware/roleMiddleware');
const {
  createSalaryRecord,
  getAllSalaryRecords,
  getSalaryById,
  getTeachersForSalary
} = require('../controllers/salaryController');

router.get('/teachers', authenticate, requireSensitiveFinance, getTeachersForSalary);
router.get('/', authenticate, requireSensitiveFinance, getAllSalaryRecords);
router.get('/:id', authenticate, requireSensitiveFinance, getSalaryById);
router.post('/', authenticate, requireSensitiveFinance, createSalaryRecord);

module.exports = router;

