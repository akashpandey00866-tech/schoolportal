const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { requireStudentOrAccounts, requireAccountsStaff, requireAccountsAdmin } = require('../middleware/roleMiddleware');
const {
  assignFeeStructureToStudent,
  getStudentFees,
  getStudentFeeById,
  updateStudentFee,
} = require('../controllers/studentFeeController');

router.get('/', authenticate, requireStudentOrAccounts, getStudentFees);
router.get('/:id', authenticate, requireStudentOrAccounts, getStudentFeeById);
router.post('/', authenticate, requireAccountsStaff, assignFeeStructureToStudent);
router.put('/:id', authenticate, requireAccountsAdmin, updateStudentFee);

module.exports = router;
