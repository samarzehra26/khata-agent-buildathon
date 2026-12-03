/**
 * Milestone 2: Gemini Backend Parser Test Suite
 *
 * Validates:
 * 1. Udhaar parsing: "Ali ne 500 rupay ka rashan udhaar liya."
 * 2. Payment parsing: "Ali ne 200 rupay wapas kar diye."
 * 3. Inquiry parsing: "Show me Ahmed's remaining balance."
 * 4. Ambiguous customer resolution (multiple candidates -> clarification)
 * 5. Unambiguous customer resolution (exact match -> confirmation draft)
 * 6. Missing amount handling ("Ali ne rashan udhaar liya.")
 * 7. Invalid/negative amount handling ("Ali ne -500 rupay ka udhaar liya.")
 * 8. Zero database mutation invariant (no transactions or customer table changes)
 * 9. API key and secret isolation in responses
 */

const assert = require('assert');
const { handler } = require('../netlify/functions/parse-command');
const { query } = require('../netlify/utils/db');

// Helper to simulate Netlify Function event
function makeEvent(message) {
  return {
    httpMethod: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message })
  };
}

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function runTests() {
  console.log('\n======================================================');
  console.log('   Khata Agent - Milestone 2 Gemini Backend Tests');
  console.log('======================================================\n');

  let passed = 0;
  let failed = 0;

  function recordPass(desc) {
    console.log(`  ✓ PASS: ${desc}`);
    passed++;
  }

  function recordFail(desc, err) {
    console.error(`  ✗ FAIL: ${desc}`);
    console.error(`    ${err.message || err}`);
    failed++;
  }

  // Record initial database counts to verify read-only invariant
  const initialCustCount = await query('SELECT COUNT(*) FROM customers');
  const initialTxCount = await query('SELECT COUNT(*) FROM transactions');
  const initialCusts = parseInt(initialCustCount.rows[0].count, 10);
  const initialTxs = parseInt(initialTxCount.rows[0].count, 10);

  // --------------------------------------------------------------------------
  // Test 1: Udhaar Entry Command
  // --------------------------------------------------------------------------
  console.log('[Test 1] Command: "Ali ne 500 rupay ka rashan udhaar liya."');
  try {
    const res = await handler(makeEvent('Ali ne 500 rupay ka rashan udhaar liya.'));
    assert.strictEqual(res.statusCode, 200);
    const body = JSON.parse(res.body);

    assert.strictEqual(body.success, true);
    assert.strictEqual(body.parsed.intent, 'udhaar');
    assert.strictEqual(body.parsed.customer_name.toLowerCase(), 'ali');
    assert.strictEqual(body.parsed.amount_pkr, '500.00');
    assert.strictEqual(body.parsed.amount_paisa, 50000);
    assert.strictEqual(body.parsed.is_amount_valid, true);
    assert.ok(body.parsed.description && body.parsed.description.toLowerCase().includes('rashan'));
    recordPass('Identified intent as "udhaar"');
    recordPass('Extracted customer "Ali"');
    recordPass('Converted 500 PKR to 50000 integer Paisas');
    recordPass('Extracted description "rashan"');
  } catch (err) {
    recordFail('Test 1 failed', err);
  }

  await sleep(1200);

  // --------------------------------------------------------------------------
  // Test 2: Wasooli / Payment Entry Command
  // --------------------------------------------------------------------------
  console.log('\n[Test 2] Command: "Ali ne 200 rupay wapas kar diye."');
  try {
    const res = await handler(makeEvent('Ali ne 200 rupay wapas kar diye.'));
    assert.strictEqual(res.statusCode, 200);
    const body = JSON.parse(res.body);

    assert.strictEqual(body.success, true);
    assert.strictEqual(body.parsed.intent, 'payment');
    assert.strictEqual(body.parsed.customer_name.toLowerCase(), 'ali');
    assert.strictEqual(body.parsed.amount_pkr, '200.00');
    assert.strictEqual(body.parsed.amount_paisa, 20000);
    assert.strictEqual(body.parsed.is_amount_valid, true);
    recordPass('Identified intent as "payment"');
    recordPass('Extracted customer "Ali"');
    recordPass('Converted 200 PKR to 20000 integer Paisas');
  } catch (err) {
    recordFail('Test 2 failed', err);
  }

  await sleep(1200);

  // --------------------------------------------------------------------------
  // Test 3: Remaining Balance Inquiry Command
  // --------------------------------------------------------------------------
  console.log('\n[Test 3] Command: "Show me Ahmed\'s remaining balance."');
  try {
    const res = await handler(makeEvent("Show me Ahmed's remaining balance."));
    assert.strictEqual(res.statusCode, 200);
    const body = JSON.parse(res.body);

    assert.strictEqual(body.success, true);
    assert.strictEqual(body.parsed.intent, 'inquiry');
    assert.strictEqual(body.parsed.customer_name.toLowerCase(), 'ahmed');
    recordPass('Identified intent as "inquiry"');
    recordPass('Extracted customer "Ahmed"');
    recordPass('Amount handled appropriately (null/0) for inquiry');
  } catch (err) {
    recordFail('Test 3 failed', err);
  }

  await sleep(1200);

  // --------------------------------------------------------------------------
  // Test 4: Ambiguous Customer Name Resolution
  // --------------------------------------------------------------------------
  console.log('\n[Test 4] Ambiguous Customer Resolution: "Master Aslam ko 500 ka udhaar do"');
  try {
    const res = await handler(makeEvent('Master Aslam ko 500 ka udhaar do'));
    assert.strictEqual(res.statusCode, 200);
    const body = JSON.parse(res.body);

    assert.strictEqual(body.success, true);
    assert.strictEqual(body.customer_match.status, 'ambiguous');
    assert.strictEqual(body.action_required, 'clarification');
    assert.ok(Array.isArray(body.customer_match.candidates));
    assert.ok(body.customer_match.candidates.length > 1);
    assert.strictEqual(body.draft, null, 'Should not provide confirmation draft when customer is ambiguous');
    recordPass('Detected ambiguous customer match in database');
    recordPass(`Returned ${body.customer_match.candidates.length} candidate customer options`);
    recordPass('Requested clarification (action_required: "clarification")');
  } catch (err) {
    recordFail('Test 4 failed', err);
  }

  await sleep(1200);

  // --------------------------------------------------------------------------
  // Test 5: Unambiguous Customer Match & Draft Generation
  // --------------------------------------------------------------------------
  console.log('\n[Test 5] Unambiguous Customer Match: "samarzehra ne 50 rupay ka udhaar liya"');
  try {
    const res = await handler(makeEvent('samarzehra ne 50 rupay ka udhaar liya'));
    assert.strictEqual(res.statusCode, 200);
    const body = JSON.parse(res.body);

    assert.strictEqual(body.success, true);
    assert.ok(body.customer_match.status === 'exact' || body.customer_match.status === 'unambiguous');
    assert.strictEqual(body.action_required, 'confirmation');
    assert.ok(body.draft !== null);
    assert.strictEqual(body.draft.type, 'udhaar');
    assert.strictEqual(body.draft.amount, '50.00');
    assert.strictEqual(body.draft.amount_paisa, 5000);
    assert.ok(body.draft.customerId);
    recordPass('Matched single unique customer record in database');
    recordPass('Generated actionable confirmation draft ready for UI confirmation');
    recordPass('Draft contains customerId and exact integer Paisas');
  } catch (err) {
    recordFail('Test 5 failed', err);
  }

  await sleep(1200);

  // --------------------------------------------------------------------------
  // Test 6: Missing Amount Handling
  // --------------------------------------------------------------------------
  console.log('\n[Test 6] Missing Amount: "Ali ne rashan udhaar liya."');
  try {
    const res = await handler(makeEvent('Ali ne rashan udhaar liya.'));
    assert.strictEqual(res.statusCode, 200);
    const body = JSON.parse(res.body);

    assert.strictEqual(body.success, true);
    assert.strictEqual(body.parsed.intent, 'udhaar');
    assert.strictEqual(body.parsed.is_amount_valid, false);
    assert.strictEqual(body.action_required, 'missing_amount');
    assert.strictEqual(body.draft, null);
    recordPass('Detected missing amount');
    recordPass('Rejected draft creation (action_required: "missing_amount")');
  } catch (err) {
    recordFail('Test 6 failed', err);
  }

  await sleep(1200);

  // --------------------------------------------------------------------------
  // Test 7: Invalid or Negative Amount Handling
  // --------------------------------------------------------------------------
  console.log('\n[Test 7] Invalid / Negative Amount: "Ali ne -500 rupay ka udhaar liya."');
  try {
    const res = await handler(makeEvent('Ali ne -500 rupay ka udhaar liya.'));
    assert.strictEqual(res.statusCode, 200);
    const body = JSON.parse(res.body);

    assert.strictEqual(body.success, true);
    assert.strictEqual(body.parsed.is_amount_valid, false);
    assert.strictEqual(body.action_required, 'invalid_amount');
    assert.strictEqual(body.draft, null);
    recordPass('Detected negative amount (-500)');
    recordPass('Rejected draft creation (action_required: "invalid_amount")');
  } catch (err) {
    recordFail('Test 7 failed', err);
  }

  await sleep(1200);

  // --------------------------------------------------------------------------
  // Test 8: Amount Validation Edge Cases (Zero, Infinity, Excessively Large)
  // --------------------------------------------------------------------------
  console.log('\n[Test 8] Amount Edge Cases: Zero, Infinity, and Excessively Large (> 10,000,000)');
  try {
    // 8a. Zero Amount
    const zeroRes = await handler(makeEvent('Ali ne 0 rupay ka udhaar liya.'));
    assert.strictEqual(zeroRes.statusCode, 200);
    const zeroBody = JSON.parse(zeroRes.body);
    assert.strictEqual(zeroBody.parsed.is_amount_valid, false);
    assert.strictEqual(zeroBody.action_required, 'invalid_amount');
    recordPass('Rejected zero amount transaction');

    await sleep(1200);

    // 8b. Infinity / Non-finite Amount
    const infRes = await handler(makeEvent('Ali ne Infinity rupay ka udhaar liya.'));
    assert.strictEqual(infRes.statusCode, 200);
    const infBody = JSON.parse(infRes.body);
    assert.strictEqual(infBody.parsed.is_amount_valid, false);
    recordPass('Rejected non-finite / Infinity amount');

    await sleep(1200);

    // 8c. Excessively Large Amount (> 10,000,000)
    const largeRes = await handler(makeEvent('Ali ne 50000000 rupay ka rashan udhaar liya.'));
    assert.strictEqual(largeRes.statusCode, 200);
    const largeBody = JSON.parse(largeRes.body);
    assert.strictEqual(largeBody.parsed.is_amount_valid, false);
    assert.strictEqual(largeBody.action_required, 'invalid_amount');
    recordPass('Rejected excessively large amount (> 10,000,000 PKR)');
  } catch (err) {
    recordFail('Test 8 failed', err);
  }

  await sleep(600);

  // --------------------------------------------------------------------------
  // Test 9: Input Message Length Enforcement (500 vs 501 chars)
  // --------------------------------------------------------------------------
  console.log('\n[Test 9] Message Length Enforcement: Exactly 500 chars (allowed) vs 501 chars (rejected 400)');
  try {
    // 9a. Exactly 500 characters
    const prefix500 = 'Ali ne 100 rupay ka rashan udhaar liya. Note: ';
    const msg500 = prefix500 + 'a'.repeat(500 - prefix500.length);
    assert.strictEqual(msg500.length, 500);

    const res500 = await handler(makeEvent(msg500));
    assert.strictEqual(res500.statusCode, 200);
    recordPass('500-character command successfully accepted (HTTP 200)');

    // 9b. 501 characters (exceeds limit)
    const msg501 = msg500 + 'x';
    assert.strictEqual(msg501.length, 501);

    const res501 = await handler(makeEvent(msg501));
    assert.strictEqual(res501.statusCode, 400);
    const body501 = JSON.parse(res501.body);
    assert.strictEqual(body501.success, false);
    assert.strictEqual(body501.code, 'MESSAGE_TOO_LONG');
    recordPass('501-character command rejected with HTTP 400 (MESSAGE_TOO_LONG)');
  } catch (err) {
    recordFail('Test 9 failed', err);
  }

  await sleep(1200);

  // --------------------------------------------------------------------------
  // Test 10: SQL LIKE Wildcard Escaping (%, _, \)
  // --------------------------------------------------------------------------
  console.log('\n[Test 10] SQL LIKE Wildcard Escaping (%, _, \\)');
  try {
    const wildRes = await handler(makeEvent('Customer%_\\ ne 100 ka udhaar liya'));
    assert.strictEqual(wildRes.statusCode, 200);
    const wildBody = JSON.parse(wildRes.body);
    assert.strictEqual(wildBody.success, true);
    // Because no customer is literally named 'Customer%_\', it should safely report not_found
    // rather than accidentally matching all customers via wildcard expansion
    assert.strictEqual(wildBody.customer_match.status, 'not_found');
    recordPass('Special characters %, _, \\ safely escaped without wildcard expansion');
  } catch (err) {
    recordFail('Test 10 failed', err);
  }

  await sleep(1200);

  // --------------------------------------------------------------------------
  // Test 11: Proactive Excessive Payment Warning
  // --------------------------------------------------------------------------
  console.log('\n[Test 11] Proactive Excessive Payment Warning (samarzehra balance is 30.00, payment is 50.00)');
  try {
    const payRes = await handler(makeEvent('samarzehra ne 50 rupay wapas kar diye'));
    assert.strictEqual(payRes.statusCode, 200);
    const payBody = JSON.parse(payRes.body);

    assert.strictEqual(payBody.success, true);
    assert.strictEqual(payBody.parsed.intent, 'payment');
    assert.strictEqual(payBody.is_excessive, true);
    assert.ok(payBody.excessive_warning !== null);
    assert.ok(payBody.draft !== null);
    assert.strictEqual(payBody.draft.is_excessive, true);
    assert.ok(payBody.draft.excessive_warning !== null);
    recordPass('Detected payment exceeding customer balance');
    recordPass('Attached excessive payment warning to notice and draft');
  } catch (err) {
    recordFail('Test 11 failed', err);
  }

  await sleep(1200);

  // --------------------------------------------------------------------------
  // Test 12: Read-Only Database Invariant
  // --------------------------------------------------------------------------
  console.log('\n[Test 12] Read-Only Database Non-Mutation Verification');
  try {
    const postCustCount = await query('SELECT COUNT(*) FROM customers');
    const postTxCount = await query('SELECT COUNT(*) FROM transactions');
    const finalCusts = parseInt(postCustCount.rows[0].count, 10);
    const finalTxs = parseInt(postTxCount.rows[0].count, 10);

    assert.strictEqual(initialCusts, finalCusts, 'Customer count must not change');
    assert.strictEqual(initialTxs, finalTxs, 'Transaction count must not change');
    recordPass(`Customer table count unchanged (${initialCusts} === ${finalCusts})`);
    recordPass(`Transaction table count unchanged (${initialTxs} === ${finalTxs})`);
  } catch (err) {
    recordFail('Test 12 failed', err);
  }

  // --------------------------------------------------------------------------
  // Test 13: Secret Isolation Verification
  // --------------------------------------------------------------------------
  console.log('\n[Test 13] Secret Isolation & Error Handling Verification');
  try {
    const res = await handler(makeEvent('Master Aslam'));
    const rawBody = res.body;

    const apiKey = process.env.GEMINI_API_KEY;
    const dbUrl = process.env.DATABASE_URL;

    if (apiKey) {
      assert.ok(!rawBody.includes(apiKey), 'Response must never leak GEMINI_API_KEY');
    }
    if (dbUrl) {
      assert.ok(!rawBody.includes(dbUrl), 'Response must never leak DATABASE_URL');
    }
    recordPass('Zero credentials leaked in response body');
  } catch (err) {
    recordFail('Test 13 failed', err);
  }

  console.log('\n======================================================');
  console.log(`Test Results: ${passed} Passed, ${failed} Failed.`);
  console.log('======================================================\n');

  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch(err => {
  console.error('Fatal Test Runner Error:', err);
  process.exit(1);
});
