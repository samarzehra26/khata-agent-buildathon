/**
 * Khata Agent - API Client
 * Reusable wrapper for Netlify Functions backend calls connected to Neon PostgreSQL.
 */

const API = {
  baseUrl: '/api',

  /**
   * Helper to generate a unique UUIDv4 for idempotency keys
   * @returns {string}
   */
  generateUUID() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  },

  /**
   * Generic request helper
   * @param {string} endpoint
   * @param {RequestInit} options
   * @returns {Promise<any>}
   */
  async request(endpoint, options = {}) {
    try {
      const response = await fetch(`${this.baseUrl}/${endpoint}`, {
        headers: {
          'Content-Type': 'application/json',
          ...(options.headers || {})
        },
        ...options
      });

      const responseData = await response.json().catch(() => ({}));

      if (!response.ok) {
        const error = new Error(responseData.message || `API error: ${response.status}`);
        error.code = responseData.code || 'UNKNOWN_ERROR';
        error.status = response.status;
        error.data = responseData;
        throw error;
      }

      return responseData;
    } catch (error) {
      console.error(`API Error calling ${endpoint}:`, error);
      throw error;
    }
  },

  /**
   * Health check to test backend connection
   */
  async checkHealth() {
    return this.request('health');
  },

  /**
   * Get all customers and dashboard overview metrics
   * Returns: { success: true, count, metrics, data: [customers] }
   */
  async getCustomers() {
    return this.request('customers');
  },

  /**
   * Create a new customer record
   * @param {{ name: string, urdu_name?: string, phone?: string, opening_balance?: number|string }} data
   * Returns: { success: true, message, data: customer, openingTransaction? }
   */
  async createCustomer(data) {
    return this.request('customers', {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },

  /**
   * Get single customer profile and chronological transactions
   * @param {string} customerId (UUID)
   * Returns: { success: true, customer, transactions }
   */
  async getCustomer(customerId) {
    return this.request(`customer?id=${encodeURIComponent(customerId)}`);
  },

  /**
   * Update customer profile info
   * @param {string} customerId
   * @param {{ name?: string, urdu_name?: string, phone?: string }} data
   */
  async updateCustomer(customerId, data) {
    return this.request(`customer?id=${encodeURIComponent(customerId)}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  },

  /**
   * Get transactions (optionally filtered by customerId)
   * @param {string} [customerId]
   * Returns: { success: true, count, data: [transactions] }
   */
  async getTransactions(customerId = null) {
    const endpoint = customerId
      ? `transactions?customerId=${encodeURIComponent(customerId)}`
      : 'transactions';
    return this.request(endpoint);
  },

  /**
   * Record a new transaction (Udhaar or Payment)
   * @param {{ customerId: string, type: 'udhaar'|'payment', amount: number|string, description?: string, idempotencyKey?: string }} data
   * Returns: { success: true, message, data: tx, customer }
   */
  async recordTransaction(data) {
    const payload = {
      ...data,
      idempotencyKey: data.idempotencyKey || this.generateUUID()
    };
    return this.request('transactions', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  /**
   * Parse shopkeeper natural language command using Gemini backend parser
   * @param {string} message - Shopkeeper voice/text command in Urdu, Roman Urdu, or English
   * Returns: { success: true, action_required, draft, customer_match, inquiry, notice, is_excessive, excessive_warning }
   */
  async parseCommand(message) {
    return this.request('parse-command', {
      method: 'POST',
      body: JSON.stringify({ message })
    });
  },

  /**
   * Convert Urdu script text to natural Roman Urdu using backend Gemini transliterator
   * Only called on-demand when no Roman Urdu summary is already available.
   * @param {string} text - Urdu text to romanize
   * Returns: { success: true, original_text, roman_urdu }
   */
  async toRomanUrdu(text) {
    return this.request('parse-command', {
      method: 'POST',
      body: JSON.stringify({ action: 'romanize', text })
    });
  }
};

