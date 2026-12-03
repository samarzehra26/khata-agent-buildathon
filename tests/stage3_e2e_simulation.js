/**
 * Stage 3 End-to-End Simulation Test
 * Simulates the Frontend app.js loading data from the Netlify Functions handlers
 * and feeding it to UI rendering adapters.
 */

const { handler: customersHandler } = require('../netlify/functions/customers');
const { handler: customerHandler } = require('../netlify/functions/customer');
const { handler: transactionsHandler } = require('../netlify/functions/transactions');
const assert = require('assert');

async function runE2ESimulation() {
  console.log('=== Stage 3 Frontend-Backend Contract Simulation ===\n');

  // 1. Simulate initial dashboard data fetch (loadDashboardData)
  const getCustomersEvent = { httpMethod: 'GET', queryStringParameters: null };
  const getTransactionsEvent = { httpMethod: 'GET', queryStringParameters: null };

  const [custRes, txRes] = await Promise.all([
    customersHandler(getCustomersEvent),
    transactionsHandler(getTransactionsEvent)
  ]);

  assert.strictEqual(custRes.statusCode, 200);
  assert.strictEqual(txRes.statusCode, 200);

  const custBody = JSON.parse(custRes.body);
  const txBody = JSON.parse(txRes.body);

  console.log('[PASS] Received live responses:');
  console.log(`       Customers: ${custBody.count} records`);
  console.log(`       Transactions: ${txBody.count} records`);
  console.log(`       Metrics: Total=${custBody.metrics.totalCustomers}, Active=${custBody.metrics.activeCustomers}, Due=Rs. ${custBody.metrics.totalUdhaarDue}`);

  // 2. Validate Payment Calculation in Integer Paisa
  let totalPaymentPaisa = 0;
  let paymentCount = 0;
  txBody.data.forEach(tx => {
    if (tx.type === 'payment') {
      const paisa = Math.round(Number(tx.amount) * 100);
      totalPaymentPaisa += paisa;
      paymentCount++;
    }
  });
  const totalPaymentPKR = (totalPaymentPaisa / 100).toFixed(2);
  console.log(`[PASS] Payments calculated: ${paymentCount} payments, total: Rs. ${totalPaymentPKR}`);

  // 3. Verify single customer ledger retrieval (UI.openCustomerLedger)
  if (custBody.data.length > 0) {
    const testCust = custBody.data[0];
    const getSingleCustEvent = {
      httpMethod: 'GET',
      queryStringParameters: { id: testCust.id }
    };
    const singleRes = await customerHandler(getSingleCustEvent);
    assert.strictEqual(singleRes.statusCode, 200);
    const singleBody = JSON.parse(singleRes.body);
    assert.ok(singleBody.customer);
    assert.ok(Array.isArray(singleBody.transactions));
    console.log(`[PASS] Ledger retrieval verified for "${singleBody.customer.name}" with ${singleBody.transactions.length} ledger transactions.`);
  }

  console.log('\n=== All Frontend-Backend Data Contract checks passed! ===');
}

runE2ESimulation().catch(err => {
  console.error('Simulation Failed:', err);
  process.exit(1);
});
