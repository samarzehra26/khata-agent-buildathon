/**
 * Khata Agent - Netlify Function: Transactions
 * Endpoints:
 *  POST /.netlify/functions/transactions - Record udhaar or payment with ACID row locking & idempotency
 *  GET  /.netlify/functions/transactions - Query recent transactions (optionally by customerId)
 */

const db = require('../utils/db');

const headers = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Compare an incoming request payload with an existing recorded transaction
 * Verifies customer_id, type, amount, and description match.
 */
function isPayloadIdentical(existing, customerId, type, amountPaisa, description) {
  const existingAmtPaisa = db.Money.toPaisa(existing.amount);
  const existingDesc = (existing.description || '').trim();
  const reqDesc = (description || '').trim();

  return (
    existing.customer_id === customerId &&
    existing.type === type &&
    existingAmtPaisa === amountPaisa &&
    existingDesc === reqDesc
  );
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers, body: '' };
  }

  try {
    // -------------------------------------------------------------------------
    // GET: Query transactions
    // -------------------------------------------------------------------------
    if (event.httpMethod === 'GET') {
      const q = event.queryStringParameters || {};
      const customerId = q.customerId;

      if (customerId && !UUID_REGEX.test(customerId)) {
        return {
          statusCode: 400,
          headers,
          body: JSON.stringify({
            success: false,
            code: 'INVALID_CUSTOMER_ID',
            message: 'Provided customerId query parameter is not a valid UUID.'
          })
        };
      }

      let result;
      if (customerId) {
        result = await db.query(
          `SELECT t.id, t.customer_id, c.name AS customer_name, t.type, t.amount, t.description, t.idempotency_key, t.created_at
           FROM transactions t
           JOIN customers c ON c.id = t.customer_id
           WHERE t.customer_id = $1
           ORDER BY t.created_at DESC;`,
          [customerId]
        );
      } else {
        result = await db.query(
          `SELECT t.id, t.customer_id, c.name AS customer_name, t.type, t.amount, t.description, t.idempotency_key, t.created_at
           FROM transactions t
           JOIN customers c ON c.id = t.customer_id
           ORDER BY t.created_at DESC
           LIMIT 50;`
        );
      }

      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({
          success: true,
          count: result.rows.length,
          data: result.rows
        })
      };
    }

    // -------------------------------------------------------------------------
    // POST: Record Udhaar or Payment
    // -------------------------------------------------------------------------
    if (event.httpMethod === 'POST') {
      let body;
      try {
        body = JSON.parse(event.body || '{}');
      } catch (err) {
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

      const { customerId, type, amount, description, idempotencyKey } = body;

      // 1. Validate Customer ID
      if (!customerId || !UUID_REGEX.test(customerId)) {
        return {
          statusCode: 400,
          headers,
          body: JSON.stringify({
            success: false,
            code: 'INVALID_CUSTOMER_ID',
            message: 'Valid customerId (UUID) is required.'
          })
        };
      }

      // 2. Validate Transaction Type
      if (type !== 'udhaar' && type !== 'payment') {
        return {
          statusCode: 400,
          headers,
          body: JSON.stringify({
            success: false,
            code: 'INVALID_TYPE',
            message: "Transaction type must be strictly 'udhaar' or 'payment'."
          })
        };
      }

      // 3. Validate Amount using integer Paisa precision
      const amountPaisa = db.Money.toPaisa(amount);
      if (isNaN(amountPaisa) || amountPaisa <= 0) {
        return {
          statusCode: 400,
          headers,
          body: JSON.stringify({
            success: false,
            code: 'INVALID_AMOUNT',
            message: 'Transaction amount must be a positive number greater than 0.'
          })
        };
      }

      // 4. Validate Idempotency Key
      if (!idempotencyKey || typeof idempotencyKey !== 'string' || idempotencyKey.trim().length === 0 || idempotencyKey.length > 100) {
        return {
          statusCode: 400,
          headers,
          body: JSON.stringify({
            success: false,
            code: 'INVALID_IDEMPOTENCY_KEY',
            message: 'idempotencyKey is required (string, max 100 characters).'
          })
        };
      }

      const cleanIdempotencyKey = idempotencyKey.trim();
      const cleanDescription = typeof description === 'string' ? description.trim() : null;

      // 5. Pre-check for existing idempotency key
      const preCheck = await db.query(
        `SELECT id, customer_id, type, amount, description, idempotency_key, created_at
         FROM transactions
         WHERE idempotency_key = $1;`,
        [cleanIdempotencyKey]
      );

      if (preCheck.rows.length > 0) {
        const existing = preCheck.rows[0];
        if (isPayloadIdentical(existing, customerId, type, amountPaisa, cleanDescription)) {
          return {
            statusCode: 200,
            headers,
            body: JSON.stringify({
              success: true,
              idempotentReplay: true,
              message: 'Transaction already recorded (idempotent replay).',
              data: existing
            })
          };
        } else {
          return {
            statusCode: 409,
            headers,
            body: JSON.stringify({
              success: false,
              code: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
              message: 'This idempotency key was previously submitted with different transaction parameters.'
            })
          };
        }
      }

      // 6. Interactive ACID Transaction with Row-Level Locking
      const client = await db.getClient();
      try {
        await client.query('BEGIN');

        // Lock customer row to prevent concurrent balance mutations
        const lockRes = await client.query(
          `SELECT id, balance, status FROM customers WHERE id = $1 FOR UPDATE;`,
          [customerId]
        );

        if (lockRes.rows.length === 0) {
          await client.query('ROLLBACK');
          return {
            statusCode: 404,
            headers,
            body: JSON.stringify({
              success: false,
              code: 'CUSTOMER_NOT_FOUND',
              message: `Customer ${customerId} does not exist.`
            })
          };
        }

        const currentBalancePaisa = db.Money.toPaisa(lockRes.rows[0].balance);

        // Excessive payment validation
        if (type === 'payment' && amountPaisa > currentBalancePaisa) {
          await client.query('ROLLBACK');
          return {
            statusCode: 400,
            headers,
            body: JSON.stringify({
              success: false,
              code: 'EXCESSIVE_PAYMENT',
              message: `Wasooli ki raqam (Rs. ${db.Money.fromPaisa(amountPaisa)}) kul baqaya udhaar (Rs. ${db.Money.fromPaisa(currentBalancePaisa)}) se zyada nahi ho sakti.`,
              currentBalance: db.Money.fromPaisa(currentBalancePaisa),
              attemptedAmount: db.Money.fromPaisa(amountPaisa)
            })
          };
        }

        // Calculate new balance & status
        let newBalancePaisa;
        let newStatus;

        if (type === 'udhaar') {
          newBalancePaisa = currentBalancePaisa + amountPaisa;
          newStatus = 'active';
        } else {
          newBalancePaisa = currentBalancePaisa - amountPaisa;
          newStatus = newBalancePaisa === 0 ? 'settled' : 'active';
        }

        const formattedAmount = db.Money.fromPaisa(amountPaisa);
        const formattedNewBalance = db.Money.fromPaisa(newBalancePaisa);

        // Insert immutable transaction entry
        const txRes = await client.query(
          `INSERT INTO transactions (customer_id, type, amount, description, idempotency_key)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING id, customer_id, type, amount, description, idempotency_key, created_at;`,
          [customerId, type, formattedAmount, cleanDescription, cleanIdempotencyKey]
        );

        // Update customer balance & status atomically
        const custRes = await client.query(
          `UPDATE customers
           SET balance = $1, status = $2, updated_at = NOW()
           WHERE id = $3
           RETURNING id, name, urdu_name, phone, balance, status, created_at, updated_at;`,
          [formattedNewBalance, newStatus, customerId]
        );

        await client.query('COMMIT');

        return {
          statusCode: 201,
          headers,
          body: JSON.stringify({
            success: true,
            message: type === 'udhaar' ? 'Udhaar entry recorded successfully.' : 'Payment entry recorded successfully.',
            data: txRes.rows[0],
            customer: custRes.rows[0]
          })
        };
      } catch (txError) {
        // Explicit ROLLBACK on failure
        try {
          await client.query('ROLLBACK');
        } catch (rbErr) {
          console.error('Failed to rollback transaction:', rbErr);
        }

        // Handle simultaneous race condition on idempotency_key (PostgreSQL error 23505)
        if (txError.code === '23505' && txError.constraint && txError.constraint.includes('idempotency')) {
          const raceCheck = await db.query(
            `SELECT id, customer_id, type, amount, description, idempotency_key, created_at
             FROM transactions
             WHERE idempotency_key = $1;`,
            [cleanIdempotencyKey]
          );

          if (raceCheck.rows.length > 0) {
            const existing = raceCheck.rows[0];
            if (isPayloadIdentical(existing, customerId, type, amountPaisa, cleanDescription)) {
              return {
                statusCode: 200,
                headers,
                body: JSON.stringify({
                  success: true,
                  idempotentReplay: true,
                  message: 'Transaction already recorded (concurrent race condition resolved).',
                  data: existing
                })
              };
            } else {
              return {
                statusCode: 409,
                headers,
                body: JSON.stringify({
                  success: false,
                  code: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
                  message: 'This idempotency key was previously submitted with different transaction parameters.'
                })
              };
            }
          }
        }

        throw txError;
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
    console.error('Transactions API Error:', error.message);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({
        success: false,
        code: 'INTERNAL_ERROR',
        message: 'A database error occurred while processing the transaction.'
      })
    };
  }
};
