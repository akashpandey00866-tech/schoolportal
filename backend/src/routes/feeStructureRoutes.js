const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { requireAccountsAccess, requireAccountsAdmin } = require('../middleware/roleMiddleware');
const { requirePortalAccess } = require('../middleware/portalMiddleware');
const {
  createFeeStructure,
  getAllFeeStructures,
  getFeeStructureById,
  updateFeeStructure,
  deleteFeeStructure
} = require('../controllers/feeStructureController');

router.use(authenticate, requirePortalAccess('accounts'));

router.get('/', requireAccountsAccess, getAllFeeStructures);
router.get('/:id', requireAccountsAccess, getFeeStructureById);
router.post('/', requireAccountsAdmin, createFeeStructure);
router.put('/:id', requireAccountsAdmin, updateFeeStructure);
router.delete('/:id', requireAccountsAdmin, deleteFeeStructure);

module.exports = router;

