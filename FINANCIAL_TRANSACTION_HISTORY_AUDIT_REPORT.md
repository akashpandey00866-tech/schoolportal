# FINANCIAL TRANSACTION HISTORY SYSTEM - AUDIT REPORT

**Project:** E:\schoolportal
**Date:** December 12, 2026
**Auditor:** System Analysis
**Database:** schoolportal_staging (MongoDB)

---

## 1. EXECUTIVE SUMMARY

**Critical Issue:** The **FeePayment collection has 19 duplicate `transactionId` values** (each appearing 2-4 times), causing data integrity issues and potential E11000 duplicate key errors when unique indexes are enforced.

**Status:** ðŸ”´ **CRITICAL** - Requires immediate fix before production deployment.

---

## 2. DETAILED AUDIT FINDINGS

### 2.1 Collection-Level Analysis

| Collection | Total Docs | Unique Index Status | Duplicate Issues Found |
|------------|------------|---------------------|------------------------|
| **FinancialTransaction** | 28 | âœ… `transactionId_1` (unique) | **None** - All 28 unique |
| **FeePayment** | 58 | âŒ No unique index on `transactionId` | **19 duplicate `transactionId` values** (2-4 each) |
| **FeeReceipt** | 28 | âœ… `receiptNumber_1` (unique) | **None** - All 28 unique |
| **FeePayment** | 58 | âš ï¸ Sparse unique on `razorpayPaymentId` | **32 null values** (sparse index allows) |
| **FeePayment** | 58 | âš ï¸ Sparse unique on `razorpayOrderId` | **3 null values** (sparse index allows) |
| **TransactionCounter** | 1 | âœ… `_id` unique | Sequence 19 (working) |

### 2.2 Duplicate `transactionId` Details in FeePayment

| transactionId | Count | Document IDs (ObjectId) |
|---------------|-------|-------------------------|
| TXN-2026-000001 | 4 | 6b142486..., 6b1c9aac..., 6b1c9ca3..., 6b1c9f05... |
| TXN-2026-000002 | 3 | 6b146346..., 6b1c9b7d..., 6b1c9f38... |
| TXN-2026-000003 | 3 | 6b14635b..., 6b1c9bcd..., 6b1c9fa4... |
| TXN-2026-000004 | 3 | 6b14748e..., 6b1c9c69..., 6b1c9fbc... |
| TXN-2026-000005 | 2 | 6b1474ca..., 6b1ca02c... |
| TXN-2026-000006 | 2 | 6b1474e3..., 6b1ca06e... |
| TXN-2026-000007 | 2 | 6b147511..., 6b1ca07a... |
| TXN-2026-000008 | 2 | 6b14799e..., 6b1ca0ca... |
| TXN-2026-000009 | 2 | 6b148451..., 6b1ca0f5... |
| TXN-2026-000010 | 2 | 6b14be1f..., 6b1ca113... |
| TXN-2026-000011 | 2 | 6b14be7d..., 6b1ca137... |
| TXN-2026-000012 | 2 | 6b14bf14..., 6b1ca18d... |
| TXN-2026-000013 | 2 | 6b14c0fb..., 6b1ca1bc... |
| TXN-2026-000014 | 2 | 6b14c396..., 6b1ca208... |
| TXN-2026-000015 | 2 | 6b157158..., 6b1ca25d... |
| TXN-2026-000016 | 2 | 6b187b67..., 6b1ca2d3... |
| TXN-2026-000017 | 2 | 6b1b0f5e..., 6b1ca385... |
| TXN-2026-000018 | 2 | 6b1b0feb..., 6b1ca414... |
| TXN-2026-000019 | 2 | 6b1b49b3..., 6b1ca446... |

**Total duplicate records: 42 out of 58 FeePayment documents (72%)**

### 2.3 Razorpay ID Issues

| Field | Issue | Count | Root Cause |
|-------|-------|-------|------------|
| `razorpayPaymentId` | 32 null values | 32 | Sparse unique index allows multiple nulls; payments created before verification |
| `razorpayOrderId` | 3 null values | 3 | Same - sparse index allows multiple nulls |

---

## 3. ROOT CAUSE ANALYSIS

### 3.1 Primary Root Cause: FeePayment Idempotency Failure

**Location:** `backend/src/controllers/razorpayController.js` - `settleRazorpayOrder()` function

**Code Flow:**
1. Payment initiated â†’ `createOrder()` creates FeePayment with `status: 'CREATED'` and generates `transactionId`
2. User completes payment on Razorpay â†’ Frontend calls `/verify` OR Razorpay sends webhook
3. Both paths call `settleRazorpayOrder()`
4. **Idempotency check only validates `paymentDoc.status === 'COMPLETED'`**
5. If verification and webhook arrive simultaneously (race condition), both pass the check
5. Both create new FeePayment records with **same `transactionId`**

**Vulnerable Code (razorpayController.js lines 386-395):**
```javascript
const pDoc = pSnap.docs[0];
const pData = pDoc.data();
if (pData.status === 'COMPLETED') {  // Only checks status, not transactionId uniqueness
  return { duplicate: true, payment: { id: pDoc.id, ...pData }, receipt: null };
}
// ... proceeds to create NEW FeePayment with same transactionId
```

### 3.2 Secondary Root Cause: Transaction ID Generation

**Location:** `backend/src/services/feeCalculationService.js` - `generateTransactionId()`

```javascript
let txnCounter = 0;
function generateTransactionId() {
  const year = new Date().getFullYear();
  txnCounter = (txnCounter % 999999) + 1;
  return `TXN-${year}-${String(txnCounter).padStart(6, '0')}`;
}
```

**Problems:**
1. **In-memory counter** - Resets on every backend restart
2. **Not concurrency-safe** - Multiple instances generate same IDs
3. **No persistence** - Doesn't check existing database records
4. **No atomicity** - Can generate duplicates under load

**Note:** The new `TransactionCounter` model with `generateTransactionIdAsync()` fixes this, but the old `generateTransactionId()` is still used in some places.

### 3.3 Razorpay ID Null Issues

**Root Cause:** FeePayment records created at order creation (CREATED status) don't have Razorpay IDs yet. The sparse unique indexes allow multiple nulls, but this creates confusion during reconciliation.

---

## 4. IDENTIFIER UNIQUENESS REQUIREMENTS

| Identifier | Scope | Current Uniqueness | Required Fix |
|------------|-------|-------------------|--------------|
| **Internal Transaction ID** (`FinancialTransaction.transactionId`) | Global | âœ… Unique index | âœ… Already correct |
| **Receipt Number** (`FeePayment.receiptNumber`, `FeeReceipt.receiptNumber`) | Global | âœ… Unique index | âœ… Already correct |
| **Razorpay Order ID** (`FeePayment.razorpayOrderId`) | Per-student, per-payment | âš ï¸ Sparse unique (allows nulls) | Add non-null constraint after verification |
| **Razorpay Payment ID** (`FeePayment.razorpayPaymentId`) | Per-payment | âš ï¸ Sparse unique (allows nulls) | Add non-null constraint after verification |
| **FeePayment Internal ID** (`FeePayment.transactionId`) | Global | âŒ **NO UNIQUE INDEX** | **ADD UNIQUE INDEX** |
| **FinancialTransaction ID** (`FinancialTransaction.transactionId`) | Global | âœ… Unique index | âœ… Already correct |

---

## 5. PROPOSED MIGRATION & CORRECTION PLAN

### Phase 1: Database Schema Fixes (Non-Destructive)

#### 5.1 Add Unique Index on FeePayment.transactionId
```javascript
// In FeePayment model
feePaymentSchema.index({ transactionId: 1 }, { unique: true });
```
**Risk:** Will fail due to existing duplicates. Must resolve duplicates first.

#### 5.2 Fix TransactionCounter Model Index Warning
```javascript
// Remove redundant index line in TransactionCounter.js
// transactionCounterSchema.index({ _id: 1 }, { unique: true }); // REMOVE - _id already unique
```

#### 5.3 Strengthen Razorpay ID Indexes
```javascript
// Change from sparse unique to regular unique (after ensuring no nulls for completed payments)
feePaymentSchema.index({ razorpayOrderId: 1 }, { unique: true, partialFilterExpression: { razorpayOrderId: { $exists: true, $ne: null } } });
feePaymentSchema.index({ razorpayPaymentId: 1 }, { unique: true, partialFilterExpression: { razorpayPaymentId: { $exists: true, $ne: null } } });
```

### Phase 2: Data Reconciliation (Before Index Creation)

#### 5.4 Duplicate Resolution Strategy

For each duplicate `transactionId` in FeePayment:

| Strategy | When to Use | Action |
|----------|-------------|--------|
| **Keep earliest CREATED, mark others CANCELLED** | Multiple CREATED for same order | Keep first, cancel rest |
| **Keep COMPLETED, mark others FAILED** | Mix of CREATED/COMPLETED | Keep COMPLETED |
| **Keep verified, cancel webhook duplicate** | Verification + webhook race | Keep verification result |

**Reconciliation Rules:**
1. For each `transactionId` group:
   - If any has `status: 'COMPLETED'` â†’ Keep that one, mark others `CANCELLED`
   - Else if multiple `CREATED` â†’ Keep earliest (by `createdAt`), mark others `CANCELLED`
   - Else â†’ Keep earliest, mark others `CANCELLED`

2. **Preserve FinancialTransaction records** - They are already unique and correct

3. **Update FeeReceipt references** - Point to the kept FeePayment record

#### 5.5 Null Razorpay ID Cleanup
- For completed payments with null `razorpayPaymentId`/`razorpayOrderId`: Update from webhook data or mark for manual review
- For cancelled/failed payments: Set to empty string `''` instead of null

### Phase 3: Code Fixes (After Data Cleanup)

#### 5.6 Fix Idempotency in settleRazorpayOrder()

**File:** `razorpayController.js` - `settleRazorpayOrder()`

**Changes:**
1. Check for existing `FinancialTransaction` with same `transactionId` before creating new
2. Check for existing completed `FeePayment` with same `transactionId`
3. Use atomic upsert with unique constraint handling

```javascript
// Add before creating new FeePayment
const existingTxn = await FinancialTransaction.findOne({ transactionId: pData.transactionId });
if (existingTxn) {
  // Reconcile: update existing payment instead of creating duplicate
  return handleDuplicateReconciliation(existingTxn, pData, ...);
}
```

#### 5.7 Replace All generateTransactionId() with generateTransactionIdAsync()

**Files to Update:**
- `razorpayController.js` - Already using async version âœ…
- `feePaymentController.js` - Already using async version âœ…
- `expenseController.js` - Already using async version âœ…
- `salaryController.js` - Already using async version âœ…
- **Any remaining usage** - Audit and replace

#### 5.8 Fix TransactionCounter Index Warning
Remove redundant index declaration in `TransactionCounter.js` line 26.

---

## 6. MIGRATION EXECUTION ORDER

### Step 1: Backup & Audit (âœ… Done)
- [x] Run audit script to identify all duplicates
- [x] Document all duplicate groups

### Step 2: Data Reconciliation Script
```bash
# 1. Create reconciliation script
# 2. Run in staging first
# 3. Verify results
# 4. Run in production during maintenance window
```

### Step 3: Apply Schema Changes
```bash
# 1. Add unique index on FeePayment.transactionId
# 2. Fix TransactionCounter index warning
# 3. Strengthen Razorpay ID indexes
```

### Step 4: Deploy Code Fixes
```bash
# 1. Fix idempotency in settleRazorpayOrder
# 2. Replace any remaining generateTransactionId() calls
# 3. Add duplicate detection in webhook/verify
```

### Step 4: Verification
```bash
# 1. Run audit script again - zero duplicates expected
# 2. Run integration tests
# 3. Test 50 sequential + 50 concurrent transactions
# 4. Test duplicate verification/webhook handling
# 5. Test backend restart persistence
```

---

## 7. TEST PLAN

### 7.1 Unit Tests
- [ ] TransactionCounter atomic increment under concurrency
- [ ] generateTransactionIdAsync() persistence across restarts
- [ ] FeePayment idempotency with duplicate transactionId
- [ ] settleRazorpayOrder() duplicate handling

### 7.2 Integration Tests
- [ ] 50 sequential transactions (unique IDs)
- [ ] 50 concurrent transaction allocations (unique IDs)
- [ ] Multiple payments same student (unique receipts + transactionIds)
- [ ] Multiple students simultaneous payment (unique IDs)
- [ ] Failed payment retry (new unique ID)
- [ ] Duplicate verification (idempotent)
- [ ] Duplicate webhook (idempotent)
- [ ] Backend restart (counter persistence)
- [ ] Existing historical records (no modification)
- [ ] Receipt/transaction history exports (correct associations)

### 7.3 Load Tests
- [ ] 100 concurrent payment initiations
- [ ] 100 concurrent verifications
- [ ] Mixed verification + webhook race conditions

---

## 8. RISK ASSESSMENT

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| Data loss during reconciliation | Low | High | Full backup before migration; dry-run in staging |
| Index creation failure | Medium | High | Resolve all duplicates first; test in staging |
| Race condition not fully fixed | Low | Medium | Add comprehensive integration tests |
| Historical PDF receipts break | Low | Medium | Preserve receiptNumber; only fix internal IDs |
| Performance impact of unique indexes | Low | Low | Indexes are standard; monitor query performance |

---

## 9. DELIVERABLES

1. **âœ… This Audit Report** - `FINANCIAL_TRANSACTION_HISTORY_AUDIT_REPORT.md`
2. **ðŸ”„ Reconciliation Script** - To be created
3. **ðŸ”„ Migration Script** - To be created
4. **ðŸ”„ Schema Migration** - To be applied after review
5. **ðŸ”„ Code Fixes** - Idempotency + async counter usage
6. **ðŸ”„ Test Suite** - Comprehensive integration tests
7. **ðŸ“‹ Post-Migration Verification Report** - After deployment

---

## 10. APPROVAL REQUIRED

Before implementing database changes:

- [ ] **Review this audit report** - Stakeholder approval
- [ ] **Approve reconciliation strategy** - Keep earliest vs keep completed
- [ ] **Approve migration window** - Maintenance window scheduling
- [ ] **Backup verification** - Confirm staging/production backups
- [ ] **Rollback plan** - Documented and tested

---

**Report Generated:** December 12, 2026
**Next Step:** Stakeholder review of reconciliation strategy, then create migration scripts
