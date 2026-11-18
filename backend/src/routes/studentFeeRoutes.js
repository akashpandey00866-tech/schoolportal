const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { requireAccountsAccess, requireAccountsStaff, requireAccountsAdmin } = require('../middleware/roleMiddleware');
const {
  assignFeeStructureToStudent,
  getStudentFees,
  getStudentFeeById,
  updateStudentFee
} = require('../controllers/studentFeeController');

router.get('/', authenticate, requireAccountsAccess, getStudentFees);
router.get('/:id', authenticate, requireAccountsAccess, getStudentFeeById);
router.post('/', authenticate, requireAccountsStaff, assignFeeStructureToStudent);
router.put('/:id', authenticate, requireAccountsAdmin, updateStudentFee);

module.exports = router;

