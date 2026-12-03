/**
 * Khata Agent - Netlify Function: Customer Detail
 * Endpoints:
 *  GET /.netlify/functions/customer?id=<uuid> - Customer profile & transaction journal
 *  PUT /.netlify/functions/customer?id=<uuid> - Update customer profile details
 */

const db = require('../utils/db');

const headers = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS'
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers, body: '' };
  }

  const queryParams = event.queryStringParameters || {};
  const customerId = queryParams.id;

  if (!customerId || !UUID_REGEX.test(customerId)) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({
        success: false,
        code: 'INVALID_CUSTOMER_ID',
        message: 'A valid customer UUID is required in the query parameter ?id=...'
      })
    };
  }

  try {
    // -------------------------------------------------------------------------
    // GET: Retrieve customer profile and chronological transactions
    // -------------------------------------------------------------------------
    if (event.httpMethod === 'GET') {
      const custResult = await db.query(
        `SELECT id, name, urdu_name, phone, balance, status, created_at, updated_at
         FROM customers
         WHERE id = $1;`,
        [customerId]
      );

      if (custResult.rows.length === 0) {
        return {
          statusCode: 404,
          headers,
          body: JSON.stringify({
            success: false,
            code: 'CUSTOMER_NOT_FOUND',
            message: `No customer found with ID: ${customerId}`
          })
        };
      }

      const txResult = await db.query(
        `SELECT id, type, amount, description, idempotency_key, created_at
         FROM transactions
         WHERE customer_id = $1
         ORDER BY created_at DESC;`,
        [customerId]
      );

      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({
          success: true,
          customer: custResult.rows[0],
          transactions: txResult.rows
        })
      };
    }

    // -------------------------------------------------------------------------
    // PUT: Update customer profile information
    // -------------------------------------------------------------------------
    if (event.httpMethod === 'PUT') {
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

      const name = typeof body.name === 'string' ? body.name.trim() : null;
      const urduName = typeof body.urdu_name === 'string' ? body.urdu_name.trim() : null;
      const phone = typeof body.phone === 'string' ? body.phone.trim() : null;

      if (name !== null && (name.length < 2 || name.length > 150)) {
        return {
          statusCode: 400,
          headers,
          body: JSON.stringify({
            success: false,
            code: 'INVALID_NAME',
            message: 'Customer name must be between 2 and 150 characters.'
          })
        };
      }

      const updateResult = await db.query(
        `UPDATE customers
         SET name = COALESCE($1, name),
             urdu_name = COALESCE($2, urdu_name),
             phone = COALESCE($3, phone),
             updated_at = NOW()
         WHERE id = $4
         RETURNING id, name, urdu_name, phone, balance, status, created_at, updated_at;`,
        [name, urduName, phone, customerId]
      );

      if (updateResult.rows.length === 0) {
        return {
          statusCode: 404,
          headers,
          body: JSON.stringify({
            success: false,
            code: 'CUSTOMER_NOT_FOUND',
            message: `No customer found with ID: ${customerId}`
          })
        };
      }

      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({
          success: true,
          message: 'Customer updated successfully.',
          data: updateResult.rows[0]
        })
      };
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
    console.error('Customer Detail API Error:', error.message);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({
        success: false,
        code: 'INTERNAL_ERROR',
        message: 'A database error occurred while processing the customer detail request.'
      })
    };
  }
};
