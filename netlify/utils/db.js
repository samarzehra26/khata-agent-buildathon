/**
 * Khata Agent - Database Utility
 * PostgreSQL client using Neon Serverless with WebSocket-based Pool
 * Supports parameterized queries and interactive ACID transactions (BEGIN, COMMIT, ROLLBACK).
 */

const { Pool, neonConfig } = require('@neondatabase/serverless');
const ws = require('ws');

// Configure WebSocket constructor for Node.js environment (required for Neon interactive transactions)
neonConfig.webSocketConstructor = ws;

let pool = null;

/**
 * Get or initialize the singleton connection pool
 * @returns {Pool}
 */
function getPool() {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error(
        'DATABASE_URL environment variable is not defined. ' +
        'Please ensure DATABASE_URL is set in your .env file or Netlify environment variables.'
      );
    }
    pool = new Pool({
      connectionString,
      // Keep idle timeout reasonable for serverless functions
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000
    });
  }
  return pool;
}

/**
 * Execute a single parameterized query against the database
 * @param {string} text - Parameterized SQL query (e.g. 'SELECT * FROM customers WHERE id = $1')
 * @param {Array} [params] - Query parameter values
 * @returns {Promise<any>}
 */
async function query(text, params = []) {
  const p = getPool();
  return p.query(text, params);
}

/**
 * Acquire a dedicated client for interactive multi-statement transactions
 * Remember to call client.release() in a finally block!
 * @returns {Promise<any>}
 */
async function getClient() {
  const p = getPool();
  return p.connect();
}

/**
 * Helper to execute a callback within an interactive transaction block
 * Handles BEGIN, COMMIT, ROLLBACK, and client release automatically.
 * @param {function(client: any): Promise<any>} callback
 * @returns {Promise<any>}
 */
async function withTransaction(callback) {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      console.error('Failed to rollback transaction:', rollbackError);
    }
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Precision Financial Calculation Helpers (Integer Paisas)
 * Avoids IEEE 754 floating-point inaccuracies (e.g. 0.1 + 0.2 !== 0.3)
 */
const Money = {
  /**
   * Convert PKR amount to integer Paisas (1 PKR = 100 Paisa)
   * @param {number|string} amount
   * @returns {number}
   */
  toPaisa(amount) {
    const num = typeof amount === 'number' ? amount : parseFloat(amount);
    if (isNaN(num)) return 0;
    return Math.round(num * 100);
  },

  /**
   * Convert Paisas back to 2-decimal PKR string
   * @param {number} paisa
   * @returns {string}
   */
  fromPaisa(paisa) {
    return (paisa / 100).toFixed(2);
  },

  /**
   * Check if payment exceeds current balance
   * @param {number|string} paymentAmount
   * @param {number|string} balanceAmount
   * @returns {boolean}
   */
  isExcessive(paymentAmount, balanceAmount) {
    return this.toPaisa(paymentAmount) > this.toPaisa(balanceAmount);
  }
};

module.exports = {
  getPool,
  query,
  getClient,
  withTransaction,
  Money
};
