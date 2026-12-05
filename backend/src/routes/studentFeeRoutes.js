const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { requireStudentOrAccounts, requireAccountsStaff, requireAccountsAdmin } = require('../middleware/roleMiddleware');
const {
  assignFeeStructureToStudent,
  bulkAssignFeeStructure,
  previewBulkAssignFeeStructure,
  getStudentFees,
  getStudentFeeById,
  updateStudentFee,
} = require('../controllers/studentFeeController');

router.use(authenticate);

router.get('/', requireStudentOrAccounts, getStudentFees);
router.get('/:id', requireStudentOrAccounts, getStudentFeeById);
router.post('/', requireAccountsStaff, assignFeeStructureToStudent);
router.post('/bulk-assign', requireAccountsStaff, bulkAssignFeeStructure);
router.post('/preview', requireAccountsStaff, previewBulkAssignFeeStructure);
router.put('/:id', requireAccountsAdmin, updateStudentFee);

module.exports = router;
