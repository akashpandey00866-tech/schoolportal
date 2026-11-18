const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { requireAccountsAccess, requireAccountsAdmin } = require('../middleware/roleMiddleware');
const {
  createFeeStructure,
  getAllFeeStructures,
  getFeeStructureById,
  updateFeeStructure,
  deleteFeeStructure
} = require('../controllers/feeStructureController');

router.get('/', authenticate, requireAccountsAccess, getAllFeeStructures);
router.get('/:id', authenticate, requireAccountsAccess, getFeeStructureById);
router.post('/', authenticate, requireAccountsAdmin, createFeeStructure);
router.put('/:id', authenticate, requireAccountsAdmin, updateFeeStructure);
router.delete('/:id', authenticate, requireAccountsAdmin, deleteFeeStructure);

module.exports = router;

