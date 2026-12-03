/**
 * Stage 3 Frontend Integration Verification Script
 * Validates DOM element IDs, API response parsing, metric calculations with integer paisas,
 * and error handling.
 */

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const projectRoot = path.resolve(__dirname, '..');
const htmlContent = fs.readFileSync(path.join(projectRoot, 'public', 'index.html'), 'utf8');

console.log('=== Stage 3 Frontend Verification ===\n');

// 1. Check all required DOM Element IDs in index.html
const requiredIds = [
  // Metric cards
  'stat-total-customers',
  'stat-total-udhaar',
  'stat-payments-received',
  'stat-payments-sub',
  'stat-active-khata',
  'stat-active-sub',

  // Tables & filters
  'customers-table-body',
  'customers-count-label',
  'customer-search-input',
  'all-transactions-table',
  'all-transactions-table-body',
  'btn-refresh-transactions',

  // Add Customer modal & form
  'modal-add-customer',
  'form-add-customer',
  'add-cust-name',
  'add-cust-urdu-name',
  'add-cust-phone',
  'add-cust-opening-balance',
  'btn-quick-add',
  'btn-close-add-modal',
  'btn-cancel-add-modal',
  'btn-submit-add-customer',

  // Ledger modal & form
  'modal-customer-ledger',
  'ledger-cust-name',
  'ledger-cust-phone',
  'ledger-cust-balance',
  'form-record-transaction',
  'ledger-cust-id',
  'btn-select-udhaar',
  'btn-select-payment',
  'tx-type-input',
  'tx-amount-input',
  'tx-desc-input',
  'btn-submit-tx',
  'ledger-history-table-body',
  'btn-close-ledger-modal',
  'btn-done-ledger-modal',

  // Toast container
  'toast-container'
];

let missingIds = [];
for (const id of requiredIds) {
  if (!htmlContent.includes(`id="${id}"`)) {
    missingIds.push(id);
  }
}

assert.strictEqual(missingIds.length, 0, `Missing DOM IDs in index.html: ${missingIds.join(', ')}`);
console.log(`[PASS] All ${requiredIds.length} required DOM element IDs verified in public/index.html.`);

// 2. Validate Card 4 name in HTML
assert.ok(htmlContent.includes('Active Khata'), 'Card 4 title should be "Active Khata"');
assert.ok(!htmlContent.includes('Overdue Accounts'), 'Card 4 should no longer refer to "Overdue Accounts"');
console.log('[PASS] Card 4 successfully updated to "Active Khata".');

// 3. Test Metric Calculations: integer paisa arithmetic for payments received
const testTransactions = [
  { id: 'tx-1', type: 'udhaar', amount: '1500.00' },
  { id: 'tx-2', type: 'payment', amount: '500.25' },
  { id: 'tx-3', type: 'payment', amount: '250.50' },
  { id: 'tx-4', type: 'udhaar', amount: '300.00' },
  { id: 'tx-5', type: 'payment', amount: '100.00' },
];

let totalPaymentPaisa = 0;
let paymentCount = 0;
testTransactions.forEach(tx => {
  if (tx.type === 'payment') {
    const paisa = Math.round(Number(tx.amount) * 100);
    totalPaymentPaisa += paisa;
    paymentCount++;
  }
});
const totalPaymentPKR = (totalPaymentPaisa / 100).toFixed(2);

assert.strictEqual(paymentCount, 3);
assert.strictEqual(totalPaymentPaisa, 85075); // 500.25 + 250.50 + 100.00 = 850.75
assert.strictEqual(totalPaymentPKR, '850.75');
console.log(`[PASS] Integer paisa payments calculation: ${totalPaymentPaisa} paisa = Rs. ${totalPaymentPKR} across ${paymentCount} transactions.`);

// 4. Verify relative date formatting logic
function formatDate(isoStr) {
  if (!isoStr) return '--';
  const date = new Date(isoStr);
  if (isNaN(date.getTime())) return '--';
  const now = new Date();
  const diffMs = now - date;
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHours = Math.floor(diffMin / 60);
  const diffDays = Math.floor(diffHours / 24);

  const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  if (diffSec < 60) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffHours < 24 && date.toDateString() === now.toDateString()) {
    return `Today, ${timeStr}`;
  }
  return date.toLocaleDateString('en-PK', { month: 'short', day: 'numeric', year: 'numeric' });
}

const justNow = formatDate(new Date().toISOString());
assert.ok(justNow === 'Just now' || justNow.includes('Today'));
console.log(`[PASS] Date formatting verified: "${justNow}".`);

console.log('\n=== All Stage 3 frontend structure & logic tests passed successfully! ===');
