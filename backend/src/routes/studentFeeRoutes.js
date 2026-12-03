const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { requireStudentOrAccounts, requireAccountsStaff, requireAccountsAdmin } = require('../middleware/roleMiddleware');
const { requirePortalAccess } = require('../middleware/portalMiddleware');
const {
  assignFeeStructureToStudent,
  getStudentFees,
  getStudentFeeById,
  updateStudentFee,
} = require('../controllers/studentFeeController');

router.use(authenticate, requirePortalAccess('accounts'));

router.get('/', requireStudentOrAccounts, getStudentFees);
router.get('/:id', requireStudentOrAccounts, getStudentFeeById);
router.post('/', requireAccountsStaff, assignFeeStructureToStudent);
router.put('/:id', requireAccountsAdmin, updateStudentFee);

module.exports = router;
