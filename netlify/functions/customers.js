/**
 * Khata Agent - Netlify Function: Customers
 * Endpoints:
 *  GET  /.netlify/functions/customers - Retrieve all customers and financial summary metrics
 *  POST /.netlify/functions/customers - Create new customer with optional opening balance
 */

const db = require('../utils/db');

const headers = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
};

exports.handler = async (event) => {
  // Handle CORS preflight
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers, body: '' };
  }

  try {
    // -------------------------------------------------------------------------
    // GET: List all customers and dashboard metrics
    // -------------------------------------------------------------------------
    if (event.httpMethod === 'GET') {
      const result = await db.query(`
        SELECT id, name, urdu_name, phone, balance, status, created_at, updated_at
        FROM customers
        ORDER BY created_at DESC;
      `);

      const customers = result.rows;

      // Calculate aggregates using integer Paisas to guarantee precision
      let totalUdhaarPaisa = 0;
      let settledCount = 0;
      let activeCount = 0;

      for (const cust of customers) {
        const balPaisa = db.Money.toPaisa(cust.balance);
        totalUdhaarPaisa += balPaisa;
        if (cust.status === 'settled') {
          settledCount += 1;
        } else {
          activeCount += 1;
        }
      }

      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({
          success: true,
          count: customers.length,
          metrics: {
            totalCustomers: customers.length,
            totalUdhaarDue: db.Money.fromPaisa(totalUdhaarPaisa),
            activeCustomers: activeCount,
            settledCustomers: settledCount
          },
          data: customers
        })
      };
    }

    // -------------------------------------------------------------------------
    // POST: Create customer (with atomic opening balance transaction if > 0)
    // -------------------------------------------------------------------------
    if (event.httpMethod === 'POST') {
      let body;
      try {
        body = JSON.parse(event.body || '{}');
      } catch (parseErr) {
        return {
          statusCode: 400,
          headers,
          body: JSON.stringify({
            success: false,
            code: 'INVALID_JSON',
            message: 'Malformed JSON payload in request body.'
          })
        };
      }

      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const urduName = typeof body.urdu_name === 'string' ? body.urdu_name.trim() : null;
      const phone = typeof body.phone === 'string' ? body.phone.trim() : null;

      if (!name || name.length < 2 || name.length > 150) {
        return {
          statusCode: 400,
          headers,
          body: JSON.stringify({
            success: false,
            code: 'INVALID_NAME',
            message: 'Customer name is required and must be between 2 and 150 characters.'
          })
        };
      }

      const rawOpening = body.opening_balance !== undefined ? body.opening_balance : 0;
      const openingPaisa = db.Money.toPaisa(rawOpening);

      if (openingPaisa < 0 || isNaN(openingPaisa)) {
        return {
          statusCode: 400,
          headers,
          body: JSON.stringify({
            success: false,
            code: 'INVALID_AMOUNT',
            message: 'Opening balance must be a non-negative number.'
          })
        };
      }

      const client = await db.getClient();
      try {
        await client.query('BEGIN');

        if (openingPaisa > 0) {
          const formattedOpening = db.Money.fromPaisa(openingPaisa);

          // 1. Insert customer with active status and opening balance
          const custRes = await client.query(
            `INSERT INTO customers (name, urdu_name, phone, balance, status)
             VALUES ($1, $2, $3, $4, 'active')
             RETURNING id, name, urdu_name, phone, balance, status, created_at, updated_at;`,
            [name, urduName, phone, formattedOpening]
          );

          const customer = custRes.rows[0];

          // 2. Insert opening udhaar transaction in the same transaction block
          const openingKey = `open_${customer.id}`;
          const txRes = await client.query(
            `INSERT INTO transactions (customer_id, type, amount, description, idempotency_key)
             VALUES ($1, 'udhaar', $2, 'Ibtidai Baqaya / Opening Udhaar Balance', $3)
             RETURNING id, customer_id, type, amount, description, idempotency_key, created_at;`,
            [customer.id, formattedOpening, openingKey]
          );

          await client.query('COMMIT');

          return {
            statusCode: 201,
            headers,
            body: JSON.stringify({
              success: true,
              message: 'Customer and opening balance recorded successfully.',
              data: customer,
              openingTransaction: txRes.rows[0]
            })
          };
        } else {
          // Zero opening balance: status is 'settled'
          const custRes = await client.query(
            `INSERT INTO customers (name, urdu_name, phone, balance, status)
             VALUES ($1, $2, $3, 0.00, 'settled')
             RETURNING id, name, urdu_name, phone, balance, status, created_at, updated_at;`,
            [name, urduName, phone]
          );

          await client.query('COMMIT');

          return {
            statusCode: 201,
            headers,
            body: JSON.stringify({
              success: true,
              message: 'Customer created successfully.',
              data: custRes.rows[0]
            })
          };
        }
      } catch (txErr) {
        try {
          await client.query('ROLLBACK');
        } catch (rbErr) {
          console.error('Failed to rollback customer creation:', rbErr);
        }
        throw txErr;
      } finally {
        client.release();
      }
    }

    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({
        success: false,
        code: 'METHOD_NOT_ALLOWED',
        message: `HTTP method ${event.httpMethod} is not supported on this endpoint.`
      })
    };
  } catch (error) {
    console.error('Customers API Error:', error.message);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({
        success: false,
        code: 'INTERNAL_ERROR',
        message: 'A database error occurred while processing the customer request.'
      })
    };
  }
};
