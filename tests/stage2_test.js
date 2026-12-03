/**
 * Khata Agent - Stage 2 Comprehensive Backend Test Suite
 * Tests financial precision, ACID concurrency, idempotency replay, excessive payment rejection,
 * customer creation with opening balances, and ledger mathematical audit.
 */

const fs = require('fs');
const path = require('path');

// Manually load .env if process.env.DATABASE_URL is not set
function loadEnv() {
  if (process.env.DATABASE_URL) return;
  const envPath = path.resolve(__dirname, '..', '.env');
  if (fs.existsSync(envPath)) {
    const envContent = fs.readFileSync(envPath, 'utf8');
    envContent.split(/\r?\n/).forEach(line => {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        const key = match[1];
        let val = match[2] || '';
        if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
        if (val.startsWith("'") && val.endsWith("'")) val = val.slice(1, -1);
        if (!process.env[key]) process.env[key] = val.trim();
      }
    });
  }
}

loadEnv();

const customersFn = require('../netlify/functions/customers').handler;
const customerFn = require('../netlify/functions/customer').handler;
const transactionsFn = require('../netlify/functions/transactions').handler;
const db = require('../netlify/utils/db');

let testsPassed = 0;
let testsFailed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✓ PASS: ${message}`);
    testsPassed++;
  } else {
    console.error(`  ❌ FAIL: ${message}`);
    testsFailed++;
  }
}

async function runTests() {
  console.log('\n======================================================');
  console.log('   Khata Agent - Stage 2 Backend Function Tests');
  console.log('======================================================\n');

  try {
    // -------------------------------------------------------------------------
    // TEST 1: Customer Creation with Zero Opening Balance
    // -------------------------------------------------------------------------
    console.log('[Test 1] Customer Creation with Zero Balance');
    const cust1Res = await customersFn({
      httpMethod: 'POST',
      body: JSON.stringify({
        name: 'Master Aslam (Test Zero)',
        urdu_name: 'ماسٹر اسلم',
        phone: '0345-1111222',
        opening_balance: 0
      })
    });

    assert(cust1Res.statusCode === 201, 'Status code is 201 Created');
    const cust1Data = JSON.parse(cust1Res.body);
    assert(cust1Data.data.balance === '0.00', 'Balance is 0.00');
    assert(cust1Data.data.status === 'settled', 'Status is settled');

    // -------------------------------------------------------------------------
    // TEST 2: Customer Creation with Positive Opening Balance (Atomic Tx)
    // -------------------------------------------------------------------------
    console.log('\n[Test 2] Customer Creation with Positive Opening Balance');
    const cust2Res = await customersFn({
      httpMethod: 'POST',
      body: JSON.stringify({
        name: 'Muhammad Tariq (Test Opening)',
        urdu_name: 'محمد طارق',
        phone: '0300-5123489',
        opening_balance: 1450.00
      })
    });

    assert(cust2Res.statusCode === 201, 'Status code is 201 Created');
    const cust2Data = JSON.parse(cust2Res.body);
    assert(cust2Data.data.balance === '1450.00', 'Customer balance is 1450.00');
    assert(cust2Data.data.status === 'active', 'Customer status is active');
    assert(cust2Data.openingTransaction !== undefined, 'Opening transaction was created');
    assert(cust2Data.openingTransaction.type === 'udhaar', 'Opening transaction type is udhaar');
    assert(cust2Data.openingTransaction.amount === '1450.00', 'Opening transaction amount is 1450.00');
    const testCustomerId = cust2Data.data.id;

    // -------------------------------------------------------------------------
    // TEST 3: Customer Detail & History Retrieval
    // -------------------------------------------------------------------------
    console.log('\n[Test 3] Retrieve Customer Detail and Transaction History');
    const getDetailRes = await customerFn({
      httpMethod: 'GET',
      queryStringParameters: { id: testCustomerId }
    });

    assert(getDetailRes.statusCode === 200, 'Status code is 200 OK');
    const detailData = JSON.parse(getDetailRes.body);
    assert(detailData.customer.id === testCustomerId, 'Customer ID matches');
    assert(detailData.transactions.length === 1, 'Contains 1 opening transaction');

    // -------------------------------------------------------------------------
    // TEST 4: Record Udhaar (+ Rs. 550)
    // -------------------------------------------------------------------------
    console.log('\n[Test 4] Record Udhaar (+ Rs. 550.00)');
    const tx1Key = `test_tx_udhaar_${Date.now()}`;
    const udhaarRes = await transactionsFn({
      httpMethod: 'POST',
      body: JSON.stringify({
        customerId: testCustomerId,
        type: 'udhaar',
        amount: 550.00,
        description: '2x Cooking Oil, 1kg Dal Chana',
        idempotencyKey: tx1Key
      })
    });

    assert(udhaarRes.statusCode === 201, 'Status code is 201 Created');
    const udhaarData = JSON.parse(udhaarRes.body);
    assert(udhaarData.customer.balance === '2000.00', 'Customer balance incremented to 2000.00');
    assert(udhaarData.customer.status === 'active', 'Customer status remains active');

    // -------------------------------------------------------------------------
    // TEST 5: Record Partial Payment (- Rs. 500)
    // -------------------------------------------------------------------------
    console.log('\n[Test 5] Record Partial Payment (- Rs. 500.00)');
    const tx2Key = `test_tx_pay_${Date.now()}`;
    const partialPayRes = await transactionsFn({
      httpMethod: 'POST',
      body: JSON.stringify({
        customerId: testCustomerId,
        type: 'payment',
        amount: 500.00,
        description: 'Partial Cash Repayment (wasooli)',
        idempotencyKey: tx2Key
      })
    });

    assert(partialPayRes.statusCode === 201, 'Status code is 201 Created');
    const partialPayData = JSON.parse(partialPayRes.body);
    assert(partialPayData.customer.balance === '1500.00', 'Customer balance decremented to 1500.00');
    assert(partialPayData.customer.status === 'active', 'Status remains active for remaining balance');

    // -------------------------------------------------------------------------
    // TEST 6: Excessive Payment Rejection (Attempting to pay Rs. 2,000 on 1,500 balance)
    // -------------------------------------------------------------------------
    console.log('\n[Test 6] Excessive Payment Rejection');
    const excessiveKey = `test_tx_excess_${Date.now()}`;
    const excessRes = await transactionsFn({
      httpMethod: 'POST',
      body: JSON.stringify({
        customerId: testCustomerId,
        type: 'payment',
        amount: 2000.00,
        description: 'Overpayment attempt',
        idempotencyKey: excessiveKey
      })
    });

    assert(excessRes.statusCode === 400, 'Status code is 400 Bad Request');
    const excessData = JSON.parse(excessRes.body);
    assert(excessData.code === 'EXCESSIVE_PAYMENT', 'Error code is EXCESSIVE_PAYMENT');
    assert(excessData.currentBalance === '1500.00', 'Reported balance is still 1500.00');

    // Verify balance was NOT mutated
    const checkCust = await customerFn({
      httpMethod: 'GET',
      queryStringParameters: { id: testCustomerId }
    });
    const checkData = JSON.parse(checkCust.body);
    assert(checkData.customer.balance === '1500.00', 'Customer balance preserved at 1500.00');

    // -------------------------------------------------------------------------
    // TEST 7: Idempotency Replay (Re-submitting Test 5 identical request)
    // -------------------------------------------------------------------------
    console.log('\n[Test 7] Duplicate Idempotency Replay');
    const duplicateRes = await transactionsFn({
      httpMethod: 'POST',
      body: JSON.stringify({
        customerId: testCustomerId,
        type: 'payment',
        amount: 500.00,
        description: 'Partial Cash Repayment (wasooli)',
        idempotencyKey: tx2Key
      })
    });

    assert(duplicateRes.statusCode === 200, 'Status code is 200 OK');
    const duplicateData = JSON.parse(duplicateRes.body);
    assert(duplicateData.idempotentReplay === true, 'idempotentReplay flag is true');
    assert(duplicateData.data.amount === '500.00', 'Returned original transaction receipt');

    // Verify balance was not decremented again
    const postDupCust = await customerFn({
      httpMethod: 'GET',
      queryStringParameters: { id: testCustomerId }
    });
    const postDupData = JSON.parse(postDupCust.body);
    assert(postDupData.customer.balance === '1500.00', 'Balance is still 1500.00 (not debited twice)');

    // -------------------------------------------------------------------------
    // TEST 8: Mismatched Idempotency Key Rejection (HTTP 409)
    // -------------------------------------------------------------------------
    console.log('\n[Test 8] Mismatched Idempotency Key Rejection');
    const mismatchedRes = await transactionsFn({
      httpMethod: 'POST',
      body: JSON.stringify({
        customerId: testCustomerId,
        type: 'payment',
        amount: 999.00, // Different amount with same key
        description: 'Different description',
        idempotencyKey: tx2Key
      })
    });

    assert(mismatchedRes.statusCode === 409, 'Status code is 409 Conflict');
    const mismatchedData = JSON.parse(mismatchedRes.body);
    assert(mismatchedData.code === 'IDEMPOTENCY_PAYLOAD_MISMATCH', 'Code is IDEMPOTENCY_PAYLOAD_MISMATCH');

    // -------------------------------------------------------------------------
    // TEST 9: Full Payment Settlement (Exact Balance Clear: Rs. 1,500.00)
    // -------------------------------------------------------------------------
    console.log('\n[Test 9] Full Payment Settlement (Clear to 0.00)');
    const tx3Key = `test_tx_clear_${Date.now()}`;
    const clearRes = await transactionsFn({
      httpMethod: 'POST',
      body: JSON.stringify({
        customerId: testCustomerId,
        type: 'payment',
        amount: 1500.00,
        description: 'Full Balance Clear / Hisaab Saaf',
        idempotencyKey: tx3Key
      })
    });

    assert(clearRes.statusCode === 201, 'Status code is 201 Created');
    const clearData = JSON.parse(clearRes.body);
    assert(clearData.customer.balance === '0.00', 'Customer balance is exactly 0.00');
    assert(clearData.customer.status === 'settled', 'Status successfully transitioned to settled');

    // -------------------------------------------------------------------------
    // TEST 10: Mathematical Audit: sum(udhaar) - sum(payment) === balance
    // -------------------------------------------------------------------------
    console.log('\n[Test 10] Mathematical Audit: sum(udhaar) - sum(payment) === balance');
    const finalDetailRes = await customerFn({
      httpMethod: 'GET',
      queryStringParameters: { id: testCustomerId }
    });
    const finalDetail = JSON.parse(finalDetailRes.body);

    let auditSumPaisa = 0;
    for (const tx of finalDetail.transactions) {
      const amtPaisa = db.Money.toPaisa(tx.amount);
      if (tx.type === 'udhaar') {
        auditSumPaisa += amtPaisa;
      } else if (tx.type === 'payment') {
        auditSumPaisa -= amtPaisa;
      }
    }

    const recordedBalancePaisa = db.Money.toPaisa(finalDetail.customer.balance);
    assert(
      auditSumPaisa === recordedBalancePaisa,
      `Calculated journal sum (Rs. ${db.Money.fromPaisa(auditSumPaisa)}) equals recorded balance (Rs. ${db.Money.fromPaisa(recordedBalancePaisa)})`
    );

    // -------------------------------------------------------------------------
    // TEST 11: Concurrent Transactions (Row Locking Under Simultaneous Load)
    // -------------------------------------------------------------------------
    console.log('\n[Test 11] Concurrent Payments & Row Locking (FOR UPDATE)');
    // 1. Create a customer with 1000.00 balance
    const concurrentCustRes = await customersFn({
      httpMethod: 'POST',
      body: JSON.stringify({
        name: 'Concurrent Test Customer',
        phone: '0311-0000000',
        opening_balance: 1000.00
      })
    });
    const concurrentCust = JSON.parse(concurrentCustRes.body).data;

    // 2. Fire two parallel payments of 300.00 simultaneously
    const p1 = transactionsFn({
      httpMethod: 'POST',
      body: JSON.stringify({
        customerId: concurrentCust.id,
        type: 'payment',
        amount: 300.00,
        description: 'Concurrent Payment 1',
        idempotencyKey: `concurrent_p1_${Date.now()}`
      })
    });

    const p2 = transactionsFn({
      httpMethod: 'POST',
      body: JSON.stringify({
        customerId: concurrentCust.id,
        type: 'payment',
        amount: 300.00,
        description: 'Concurrent Payment 2',
        idempotencyKey: `concurrent_p2_${Date.now()}`
      })
    });

    const [resP1, resP2] = await Promise.all([p1, p2]);
    assert(resP1.statusCode === 201 && resP2.statusCode === 201, 'Both concurrent payments succeeded without collision');

    // 3. Verify balance is exactly 1000 - 300 - 300 = 400.00
    const concurrentCheck = await customerFn({
      httpMethod: 'GET',
      queryStringParameters: { id: concurrentCust.id }
    });
    const concurrentData = JSON.parse(concurrentCheck.body);
    assert(concurrentData.customer.balance === '400.00', 'Customer balance accurately reduced to 400.00');

    // 4. Now fire two concurrent payments of 300.00 each when only 400.00 balance remains!
    // Exactly one must succeed (balance -> 100.00), and the second must be rejected with 400 EXCESSIVE_PAYMENT!
    const p3 = transactionsFn({
      httpMethod: 'POST',
      body: JSON.stringify({
        customerId: concurrentCust.id,
        type: 'payment',
        amount: 300.00,
        description: 'Concurrent Overdraw 1',
        idempotencyKey: `concurrent_overdraw1_${Date.now()}`
      })
    });

    const p4 = transactionsFn({
      httpMethod: 'POST',
      body: JSON.stringify({
        customerId: concurrentCust.id,
        type: 'payment',
        amount: 300.00,
        description: 'Concurrent Overdraw 2',
        idempotencyKey: `concurrent_overdraw2_${Date.now()}`
      })
    });

    const [resP3, resP4] = await Promise.all([p3, p4]);
    const statuses = [resP3.statusCode, resP4.statusCode].sort();
    assert(
      statuses[0] === 201 && statuses[1] === 400,
      `Row lock prevented double-spend: one succeeded (201), second rejected (400)`
    );

    // -------------------------------------------------------------------------
    // TEST 12: Customers Overview Summary Metrics
    // -------------------------------------------------------------------------
    console.log('\n[Test 12] Customers Overview Metrics');
    const allCustomersRes = await customersFn({
      httpMethod: 'GET'
    });
    assert(allCustomersRes.statusCode === 200, 'Status code is 200 OK');
    const allCustData = JSON.parse(allCustomersRes.body);
    assert(allCustData.metrics.totalCustomers >= 3, 'Total customers metric counted properly');
    assert(typeof allCustData.metrics.totalUdhaarDue === 'string', 'totalUdhaarDue is formatted string');

    console.log('\n======================================================');
    console.log(`Test Results: ${testsPassed} Passed, ${testsFailed} Failed.`);
    console.log('======================================================\n');

    process.exit(testsFailed === 0 ? 0 : 1);
  } catch (err) {
    console.error('\n❌ Unexpected Test Suite Error:', err);
    process.exit(1);
  }
}

runTests();
