/**
 * Khata Agent - UI Helper & DOM Controller
 * Handles live rendering of customers, transaction journals, overview metrics, and ledger modals.
 */

const UI = {
  // In-memory state for client-side filtering and reactivity
  customers: [],
  transactions: [],
  activeCustomerId: null,

  /**
   * Safe financial currency formatter for PKR display.
   * Preserves exact 2 decimal digits without floating point display anomalies.
   * @param {number|string} amount
   * @returns {string}
   */
  formatPKR(amount) {
    const num = Number(amount) || 0;
    return num.toLocaleString('en-PK', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  },

  /**
   * Human-readable relative or short date formatter
   * @param {string} isoStr
   * @returns {string}
   */
  formatDate(isoStr) {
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
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (date.toDateString() === yesterday.toDateString()) {
      return `Yesterday, ${timeStr}`;
    }
    if (diffDays < 7) return `${diffDays} days ago`;
    return date.toLocaleDateString('en-PK', { month: 'short', day: 'numeric', year: 'numeric' });
  },

  /**
   * Render Top 4 KPI Metric Cards on the Dashboard
   * Card 1: Total Customers
   * Card 2: Total Udhaar Due (sum of positive balances)
   * Card 3: Payments Received (sum of actual payment transactions using integer paisa)
   * Card 4: Active Khata (count of active accounts with balance > 0)
   *
   * @param {object} metrics
   * @param {Array} transactions
   */
  renderOverviewMetrics(metrics = {}, transactions = []) {
    // Card 1: Total Customers
    const statTotalCustomers = document.getElementById('stat-total-customers');
    if (statTotalCustomers) {
      statTotalCustomers.textContent = metrics.totalCustomers ?? 0;
    }

    // Card 2: Total Udhaar Due
    const statTotalUdhaar = document.getElementById('stat-total-udhaar');
    if (statTotalUdhaar) {
      statTotalUdhaar.textContent = `Rs. ${this.formatPKR(metrics.totalUdhaarDue ?? 0)}`;
    }

    // Card 3: Payments Received (Calculated strictly from actual payment transactions in integer Paisa)
    let totalPaymentPaisa = 0;
    let paymentCount = 0;
    if (Array.isArray(transactions)) {
      transactions.forEach(tx => {
        if (tx && tx.type === 'payment') {
          const paisa = Math.round(Number(tx.amount || 0) * 100);
          totalPaymentPaisa += paisa;
          paymentCount++;
        }
      });
    }
    const paymentsPKR = (totalPaymentPaisa / 100).toFixed(2);
    const statPaymentsReceived = document.getElementById('stat-payments-received');
    const statPaymentsSub = document.getElementById('stat-payments-sub');
    if (statPaymentsReceived) {
      statPaymentsReceived.textContent = `Rs. ${this.formatPKR(paymentsPKR)}`;
    }
    if (statPaymentsSub) {
      statPaymentsSub.textContent = `${paymentCount} wasooli transactions`;
    }

    // Card 4: Active Khata (Accounts with balance > 0)
    const statActiveKhata = document.getElementById('stat-active-khata');
    const statActiveSub = document.getElementById('stat-active-sub');
    if (statActiveKhata) {
      statActiveKhata.textContent = metrics.activeCustomers ?? 0;
    }
    if (statActiveSub) {
      const settledCount = metrics.settledCustomers ?? 0;
      statActiveSub.textContent = `${settledCount} settled accounts (صاف)`;
    }
  },

  /**
   * Render Customers Table
   * @param {Array} customers
   */
  renderCustomers(customers = []) {
    this.customers = customers || [];
    this._renderCustomerRows(this.customers);
    this.renderCustomersDirectory(this.customers);
  },

  /**
   * Internal customer row renderer
   * @private
   */
  _renderCustomerRows(customers, tbodyId = 'customers-table-body', countLabelId = 'customers-count-label') {
    const tbody = document.getElementById(tbodyId);
    const countLabel = document.getElementById(countLabelId);
    if (!tbody) return;

    if (!customers || customers.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6" style="text-align: center; padding: 2.5rem 1rem; color: var(--text-muted);">
            <div style="font-size: 1.5rem; margin-bottom: 0.5rem;">📒</div>
            <div>No customer khata records found.</div>
            <div style="font-size: 0.8rem; margin-top: 0.35rem;">Click <strong>+ Add Customer</strong> to create your first khata record.</div>
          </td>
        </tr>
      `;
      if (countLabel) countLabel.textContent = 'Showing 0 customers';
      return;
    }

    tbody.innerHTML = customers.map(cust => {
      const balNum = Number(cust.balance) || 0;
      const isSettled = balNum <= 0;
      const statusClass = isSettled ? 'settled' : 'active';
      const statusLabel = isSettled ? 'Settled (صاف)' : 'Active Udhaar';
      const balanceClass = isSettled ? 'cleared' : 'has-due';
      const urduName = cust.urdu_name || cust.urduName || '';
      const phone = cust.phone || '<span style="color:var(--text-muted);">None</span>';
      const lastActivity = this.formatDate(cust.updated_at || cust.created_at);

      return `
        <tr data-customer-id="${cust.id}">
          <td>
            <div class="customer-meta">
              <span class="customer-name">${this.escapeHtml(cust.name)}</span>
              ${urduName ? `<span class="customer-urdu">${this.escapeHtml(urduName)}</span>` : ''}
            </div>
          </td>
          <td class="phone-col">${phone}</td>
          <td>
            <span class="balance-amount ${balanceClass}">
              Rs. ${this.formatPKR(cust.balance)}
            </span>
          </td>
          <td>
            <span class="status-pill ${statusClass}">
              ${statusLabel}
            </span>
          </td>
          <td>
            <span class="time-ago">${lastActivity}</span>
          </td>
          <td class="text-right">
            <div class="row-actions-group">
              <button type="button" class="btn-action-small btn-action-whatsapp" title="Send WhatsApp Reminder (واٹس ایپ پر میسج بھیجیں)" onclick="UI.sendWhatsAppReminder('${cust.id}', event)">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/></svg>
                <span>WhatsApp</span>
              </button>
              <button type="button" class="btn-action-small" onclick="UI.openCustomerLedger('${cust.id}')">
                Ledger
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    if (countLabel) {
      countLabel.textContent = `Showing ${customers.length} customer record${customers.length === 1 ? '' : 's'}`;
    }
  },

  /**
   * Filter customer list based on query (Dashboard search)
   * @param {string} query
   */
  filterCustomers(query = '') {
    const q = query.trim().toLowerCase();
    if (!q) {
      this._renderCustomerRows(this.customers);
      return;
    }

    const filtered = this.customers.filter(c => {
      const nameMatch = (c.name || '').toLowerCase().includes(q);
      const phoneMatch = (c.phone || '').toLowerCase().includes(q);
      const urduMatch = (c.urdu_name || c.urduName || '').includes(q);
      return nameMatch || phoneMatch || urduMatch;
    });

    this._renderCustomerRows(filtered);
  },

  /**
   * Render Customers Directory section
   * @param {Array} customers
   */
  renderCustomersDirectory(customers = null) {
    const list = customers !== null ? customers : (this.customers || []);
    this._renderCustomerRows(list, 'directory-customers-table-body', 'directory-customers-count-label');
  },

  /**
   * Filter Customers Directory by search query and status filter
   * @param {string} query
   * @param {string} statusFilter 'all' | 'active' | 'settled'
   */
  filterCustomersDirectory(query = '', statusFilter = 'all') {
    const q = (query || '').trim().toLowerCase();
    let filtered = this.customers || [];

    // Filter by status if specified
    if (statusFilter === 'active') {
      filtered = filtered.filter(c => (Number(c.balance) || 0) > 0);
    } else if (statusFilter === 'settled') {
      filtered = filtered.filter(c => (Number(c.balance) || 0) <= 0);
    }

    // Filter by search query (name, phone, urdu name)
    if (q) {
      filtered = filtered.filter(c => {
        const nameMatch = (c.name || '').toLowerCase().includes(q);
        const phoneMatch = (c.phone || '').toLowerCase().includes(q);
        const urduMatch = (c.urdu_name || c.urduName || '').includes(q);
        return nameMatch || phoneMatch || urduMatch;
      });
    }

    this._renderCustomerRows(filtered, 'directory-customers-table-body', 'directory-customers-count-label');
  },

  /**
   * Render All Transactions Journal in Section Transactions
   * @param {Array} transactions
   */
  renderAllTransactions(transactions = []) {
    this.transactions = transactions || [];
    const tbody = document.getElementById('all-transactions-table-body');
    if (!tbody) return;

    if (!transactions || transactions.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="5" style="text-align: center; padding: 2.5rem 1rem; color: var(--text-muted);">
            No transactions recorded yet. Entries from customer ledgers will appear here.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = transactions.map(tx => {
      const isUdhaar = tx.type === 'udhaar';
      const typeBadgeClass = isUdhaar ? 'badge-danger' : 'badge-success';
      const typeLabel = isUdhaar ? '+ Udhaar (ادھار)' : '✓ Wasooli (وصولی)';
      const amountColor = isUdhaar ? 'var(--danger-text)' : 'var(--success-text)';
      const customerName = tx.customer_name || 'Customer';
      const dateStr = this.formatDate(tx.created_at);
      const desc = tx.description ? this.escapeHtml(tx.description) : '<span style="color:var(--text-muted);">-</span>';

      return `
        <tr data-tx-id="${tx.id}">
          <td style="white-space: nowrap; font-size: 0.8rem; color: var(--text-secondary);">${dateStr}</td>
          <td><strong>${this.escapeHtml(customerName)}</strong></td>
          <td><span class="status-pill ${typeBadgeClass}">${typeLabel}</span></td>
          <td style="font-weight: 700; color: ${amountColor};">Rs. ${this.formatPKR(tx.amount)}</td>
          <td style="max-width: 250px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${desc}</td>
        </tr>
      `;
    }).join('');
  },

  /**
   * Open "Add Customer" modal dialog
   * @param {string} [initialName=''] - Optional customer name to pre-fill
   */
  openAddCustomerModal(initialName = '') {
    const modal = document.getElementById('modal-add-customer');
    if (!modal) return;
    const form = document.getElementById('form-add-customer');
    if (form) form.reset();

    modal.classList.add('active');
    modal.setAttribute('aria-hidden', 'false');

    const nameInput = document.getElementById('add-cust-name');
    if (nameInput) {
      if (initialName && typeof initialName === 'string') {
        nameInput.value = initialName.trim();
      }
      setTimeout(() => nameInput.focus(), 50);
    }
  },

  /**
   * Close "Add Customer" modal dialog
   */
  closeAddCustomerModal() {
    const modal = document.getElementById('modal-add-customer');
    if (!modal) return;
    modal.classList.remove('active');
    modal.setAttribute('aria-hidden', 'true');
  },

  /**
   * Open Customer Khata Ledger Modal and load their live transactions
   * @param {string} customerId
   */
  async openCustomerLedger(customerId) {
    const modal = document.getElementById('modal-customer-ledger');
    if (!modal) return;

    this.activeCustomerId = customerId;
    this.activeCustomer = null;
    if (Array.isArray(this.customers)) {
      const cached = this.customers.find(c => String(c.id) === String(customerId));
      if (cached) this.activeCustomer = cached;
    }
    modal.classList.add('active');
    modal.setAttribute('aria-hidden', 'false');

    // Display skeleton/loading state
    const nameEl = document.getElementById('ledger-cust-name');
    const phoneEl = document.getElementById('ledger-cust-phone');
    const balanceEl = document.getElementById('ledger-cust-balance');
    const custIdInput = document.getElementById('ledger-cust-id');
    const tbody = document.getElementById('ledger-history-table-body');
    const amountInput = document.getElementById('tx-amount-input');
    const descInput = document.getElementById('tx-desc-input');

    if (custIdInput) custIdInput.value = customerId;
    if (nameEl) nameEl.textContent = 'Loading customer...';
    if (phoneEl) phoneEl.textContent = '';
    if (balanceEl) balanceEl.textContent = 'Rs. --';
    if (amountInput) amountInput.value = '';
    if (descInput) descInput.value = '';

    // Reset transaction type toggle to 'udhaar'
    this.selectTransactionType('udhaar');

    if (tbody) {
      tbody.innerHTML = `
        <tr>
          <td colspan="4" style="text-align: center; color: var(--text-muted); padding: 1.5rem;">
            Loading customer ledger...
          </td>
        </tr>
      `;
    }

    try {
      const response = await API.getCustomer(customerId);
      const cust = response.customer;
      this.activeCustomer = cust;
      const txs = response.transactions || [];

      if (nameEl) {
        const urduPart = cust.urdu_name ? ` (${cust.urdu_name})` : '';
        nameEl.textContent = `${cust.name}${urduPart}`;
      }
      if (phoneEl) {
        phoneEl.textContent = cust.phone ? `Phone: ${cust.phone}` : 'No phone registered';
      }
      if (balanceEl) {
        const balNum = Number(cust.balance) || 0;
        balanceEl.textContent = `Rs. ${this.formatPKR(cust.balance)}`;
        if (balNum <= 0) {
          balanceEl.classList.remove('udhaar-red');
          balanceEl.classList.add('payment-green');
        } else {
          balanceEl.classList.remove('payment-green');
          balanceEl.classList.add('udhaar-red');
        }
      }

      this.renderLedgerTransactions(txs);
    } catch (err) {
      console.error('Failed to load customer ledger:', err);
      if (nameEl) nameEl.textContent = 'Error loading customer';
      if (tbody) {
        tbody.innerHTML = `
          <tr>
            <td colspan="4" style="text-align: center; color: var(--danger); padding: 1.5rem;">
              Failed to load transactions: ${this.escapeHtml(err.message)}
            </td>
          </tr>
        `;
      }
      this.showToast('Could not load customer ledger: ' + err.message, 'warning');
    }
  },

  /**
   * Close Customer Ledger Modal
   */
  closeCustomerLedger() {
    const modal = document.getElementById('modal-customer-ledger');
    if (!modal) return;
    modal.classList.remove('active');
    modal.setAttribute('aria-hidden', 'true');
    this.activeCustomerId = null;
    this.activeCustomer = null;
  },

  /**
   * Render individual customer ledger transaction rows
   * @param {Array} transactions
   */
  renderLedgerTransactions(transactions = []) {
    const tbody = document.getElementById('ledger-history-table-body');
    if (!tbody) return;

    if (!transactions || transactions.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="4" style="text-align: center; color: var(--text-muted); padding: 1.25rem;">
            No transactions found for this customer.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = transactions.map(tx => {
      const isUdhaar = tx.type === 'udhaar';
      const typeBadgeClass = isUdhaar ? 'badge-danger' : 'badge-success';
      const typeLabel = isUdhaar ? '+ Udhaar' : '✓ Wasooli';
      const amountColor = isUdhaar ? 'var(--danger-text)' : 'var(--success-text)';
      const dateStr = this.formatDate(tx.created_at);
      const desc = tx.description ? this.escapeHtml(tx.description) : '<span style="color:var(--text-muted);">-</span>';

      return `
        <tr>
          <td style="white-space: nowrap; font-size: 0.8rem; color: var(--text-secondary);">${dateStr}</td>
          <td><span class="status-pill ${typeBadgeClass}">${typeLabel}</span></td>
          <td style="font-weight: 700; color: ${amountColor};">Rs. ${this.formatPKR(tx.amount)}</td>
          <td style="max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${desc}</td>
        </tr>
      `;
    }).join('');
  },

  /**
   * Toggle between Udhaar and Payment in the Ledger Modal
   * @param {'udhaar' | 'payment'} type
   */
  selectTransactionType(type) {
    const btnUdhaar = document.getElementById('btn-select-udhaar');
    const btnPayment = document.getElementById('btn-select-payment');
    const typeInput = document.getElementById('tx-type-input');

    if (typeInput) typeInput.value = type;

    if (type === 'udhaar') {
      btnUdhaar?.classList.add('selected-udhaar');
      btnPayment?.classList.remove('selected-payment');
    } else {
      btnPayment?.classList.add('selected-payment');
      btnUdhaar?.classList.remove('selected-udhaar');
    }
  },

  /**
   * Switch visible section based on sidebar nav
   * @param {string} sectionId 
   */
  switchSection(sectionId) {
    // Update nav links
    document.querySelectorAll('.nav-item').forEach(item => {
      const target = item.getAttribute('data-section');
      if (target === sectionId) {
        item.classList.add('active');
      } else {
        item.classList.remove('active');
      }
    });

    // Toggle content sections
    document.querySelectorAll('.content-section').forEach(sec => {
      if (sec.id === `section-${sectionId}`) {
        sec.classList.add('active');
      } else {
        sec.classList.remove('active');
      }
    });

    // Close mobile drawer if open
    const sidebar = document.getElementById('sidebar');
    const backdrop = document.getElementById('sidebar-backdrop');
    if (sidebar && sidebar.classList.contains('open')) {
      sidebar.classList.remove('open');
      backdrop?.classList.remove('show');
    }
  },

  /**
   * Add a message bubble into the AI chat window
   * @param {string} text
   * @param {'incoming' | 'outgoing'} type
   * @param {string} avatar
   */
  appendAiMessage(text, type = 'incoming', avatar = '🤖') {
    const thread = document.getElementById('ai-chat-thread');
    if (!thread) return;

    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const bubble = document.createElement('div');
    bubble.className = `ai-bubble ${type}`;
    bubble.innerHTML = `
      <div class="bubble-avatar">${avatar}</div>
      <div class="bubble-content">
        <p>${text}</p>
        <span class="bubble-time">${time}</span>
      </div>
    `;

    thread.appendChild(bubble);
    thread.scrollTop = thread.scrollHeight;
  },

  /**
   * Display loading state bubble while Gemini AI parses command
   * @returns {HTMLElement|null}
   */
  showAiLoading() {
    this.hideAiLoading();
    const thread = document.getElementById('ai-chat-thread');
    if (!thread) return null;

    const bubble = document.createElement('div');
    bubble.id = 'ai-loading-bubble';
    bubble.className = 'ai-bubble incoming ai-loading-bubble';
    bubble.innerHTML = `
      <div class="bubble-avatar">🤖</div>
      <div class="bubble-content">
        <div class="ai-loading-indicator">
          <span>Khata Agent soch raha hai</span>
          <span class="loading-dots"><span>.</span><span>.</span><span>.</span></span>
        </div>
      </div>
    `;

    thread.appendChild(bubble);
    thread.scrollTop = thread.scrollHeight;
    return bubble;
  },

  /**
   * Remove loading state bubble once Gemini AI finishes
   */
  hideAiLoading() {
    const loading = document.getElementById('ai-loading-bubble');
    if (loading) loading.remove();
  },

  /**
   * Render structured draft confirmation card with explicit Confirm & Save and Cancel buttons
   * @param {object} draft - { customerId, customerName, type, amount, description, is_excessive, excessive_warning, idempotencyKey }
   * @param {Function} onConfirm - Callback receiving (draft, cardElements)
   * @param {Function} onCancel - Callback receiving (draft)
   */
  renderTransactionDraftCard(draft, onConfirm, onCancel) {
    const thread = document.getElementById('ai-chat-thread');
    if (!thread) return;

    const isUdhaar = draft.type === 'udhaar';
    const typeBadgeClass = isUdhaar ? 'draft-badge-udhaar' : 'draft-badge-payment';
    const typeLabel = isUdhaar ? '+ Udhaar (ادھار)' : '✓ Wasooli (وصولی)';
    const amountFormatted = this.formatPKR(draft.amount);
    const cardId = 'draft-card-' + Date.now();
    const idempotencyKey = draft.idempotencyKey || API.generateUUID();

    const card = document.createElement('div');
    card.id = cardId;
    card.className = 'ai-bubble incoming ai-card-bubble';

    let warningHtml = '';
    if (draft.is_excessive || draft.excessive_warning) {
      const warnMsg = draft.excessive_warning || 'Wasooli ki raqam customer ke kul baqaya se zyada hai.';
      warningHtml = `
        <div class="draft-warning-box">
          <span class="warning-icon">⚠️</span>
          <div class="warning-text">
            <strong>Tanbih (Warning):</strong> ${this.escapeHtml(warnMsg)}
          </div>
        </div>
      `;
    }

    card.innerHTML = `
      <div class="bubble-avatar">🤖</div>
      <div class="bubble-content ai-draft-content">
        <div class="draft-card-header">
          <div class="draft-card-title">
            <span class="draft-sparkle">✨</span>
            <strong>Khata Entry Confirmation</strong>
          </div>
          <span class="draft-pending-pill">Pending Confirm</span>
        </div>

        <div class="draft-card-body">
          <div class="draft-row">
            <span class="draft-label">Customer (گاہک):</span>
            <span class="draft-value"><strong>${this.escapeHtml(draft.customerName)}</strong></span>
          </div>
          <div class="draft-row">
            <span class="draft-label">Transaction Type:</span>
            <span class="draft-value"><span class="draft-pill ${typeBadgeClass}">${typeLabel}</span></span>
          </div>
          <div class="draft-row">
            <span class="draft-label">Amount (رقم):</span>
            <span class="draft-value draft-amount">Rs. ${amountFormatted}</span>
          </div>
          <div class="draft-row">
            <span class="draft-label">Description (تفصیل):</span>
            <span class="draft-value">${this.escapeHtml(draft.description || '-')}</span>
          </div>
        </div>

        ${warningHtml}

        <div class="draft-card-actions">
          <button type="button" class="btn-confirm-tx" id="confirm-btn-${cardId}" ${draft.is_excessive ? 'disabled aria-disabled="true"' : ''}>
            ${draft.is_excessive ? '⛔ Payment Exceeds Balance (رقم بقایا سے زیادہ ہے)' : '✓ Confirm &amp; Save (تصدیق کریں)'}
          </button>
          <button type="button" class="btn-cancel-tx" id="cancel-btn-${cardId}">
            ✗ Cancel (منسوخ کریں)
          </button>
        </div>
        <span class="bubble-time">Just now</span>
      </div>
    `;

    thread.appendChild(card);
    thread.scrollTop = thread.scrollHeight;

    const confirmBtn = document.getElementById(`confirm-btn-${cardId}`);
    const cancelBtn = document.getElementById(`cancel-btn-${cardId}`);

    if (confirmBtn) {
      confirmBtn.addEventListener('click', async () => {
        // Defensive Guard: Never process excessive payments even if triggered programmatically
        if (draft.is_excessive) {
          confirmBtn.disabled = true;
          this.showToast('Yeh adaigi mojooda baqaya se zyada hai aur mehfooz nahi ki ja sakti.', 'error');
          return;
        }

        // Double-click protection: Disable both buttons immediately
        confirmBtn.disabled = true;
        cancelBtn.disabled = true;
        confirmBtn.innerHTML = `⏳ Saving... (اندراج ہو رہا ہے...)`;

        if (typeof onConfirm === 'function') {
          await onConfirm({
            ...draft,
            idempotencyKey
          }, {
            card,
            confirmBtn,
            cancelBtn,
            actionsContainer: card.querySelector('.draft-card-actions'),
            headerPill: card.querySelector('.draft-pending-pill')
          });
        }
      });
    }

    if (cancelBtn) {
      cancelBtn.addEventListener('click', () => {
        confirmBtn.disabled = true;
        cancelBtn.disabled = true;
        const actionsContainer = card.querySelector('.draft-card-actions');
        const headerPill = card.querySelector('.draft-pending-pill');
        if (headerPill) {
          headerPill.className = 'draft-status-pill cancelled';
          headerPill.textContent = 'Cancelled (منسوخ)';
        }
        if (actionsContainer) {
          actionsContainer.innerHTML = `
            <div class="draft-cancelled-notice">
              <span>✗ Transaction cancelled. Khatay mein koi tabdeeli nahi hui.</span>
            </div>
          `;
        }
        if (typeof onCancel === 'function') {
          onCancel(draft);
        }
      });
    }
  },

  /**
   * Render card with candidate customers when customer matching is ambiguous
   * @param {Array} candidates - List of candidate customer records
   * @param {Function} onSelect - Callback when user clicks a candidate
   */
  renderAmbiguousCandidatesCard(candidates = [], onSelect) {
    const thread = document.getElementById('ai-chat-thread');
    if (!thread) return;

    const cardId = 'candidates-card-' + Date.now();
    const card = document.createElement('div');
    card.id = cardId;
    card.className = 'ai-bubble incoming ai-card-bubble';

    const itemsHtml = candidates.map(cand => {
      const balFormatted = this.formatPKR(cand.current_balance || cand.balance || 0);
      const phoneStr = cand.phone || 'No phone';
      const urduStr = cand.urdu_name ? `(${this.escapeHtml(cand.urdu_name)})` : '';
      return `
        <div class="candidate-item" data-candidate-id="${cand.id}">
          <div class="candidate-info">
            <div class="candidate-name">
              <strong>${this.escapeHtml(cand.name)}</strong> <small class="text-muted">${urduStr}</small>
            </div>
            <div class="candidate-details">
              <span>📞 ${this.escapeHtml(phoneStr)}</span> &bull; 
              <span>Balance: <strong>Rs. ${balFormatted}</strong></span>
            </div>
          </div>
          <button type="button" class="btn-candidate-select" data-id="${cand.id}">
            Select &rarr;
          </button>
        </div>
      `;
    }).join('');

    card.innerHTML = `
      <div class="bubble-avatar">🤖</div>
      <div class="bubble-content ai-candidates-content">
        <div class="candidates-header">
          <strong>👥 Ham-naam Gaahek (Multiple Matches)</strong>
          <p class="candidates-sub">Aik se zyada customer mile hain. Barah-e-karam sahi customer chunein:</p>
        </div>
        <div class="candidates-list">
          ${itemsHtml}
        </div>
        <span class="bubble-time">Just now</span>
      </div>
    `;

    thread.appendChild(card);
    thread.scrollTop = thread.scrollHeight;

    card.querySelectorAll('.btn-candidate-select').forEach(btn => {
      btn.addEventListener('click', () => {
        const selectedId = btn.getAttribute('data-id');
        const selectedCandidate = candidates.find(c => String(c.id) === String(selectedId));
        if (selectedCandidate && typeof onSelect === 'function') {
          card.querySelectorAll('.btn-candidate-select').forEach(b => {
            b.disabled = true;
          });
          btn.textContent = '✓ Selected';
          btn.style.backgroundColor = 'var(--primary)';
          btn.style.color = '#fff';
          onSelect(selectedCandidate);
        }
      });
    });
  },

  /**
   * Render Read-Only Customer Balance Inquiry Card
   * @param {object} inquiry
   */
  renderBalanceInquiryCard(inquiry = {}) {
    const thread = document.getElementById('ai-chat-thread');
    if (!thread) return;

    const card = document.createElement('div');
    card.className = 'ai-bubble incoming ai-card-bubble';
    const balNum = Number(inquiry.current_balance_pkr || 0);
    const isSettled = balNum <= 0;
    const balanceClass = isSettled ? 'cleared' : 'has-due';
    const statusLabel = isSettled ? 'Settled (صاف)' : 'Active Udhaar (واجب الادا)';
    const urduName = inquiry.urdu_name ? `(${this.escapeHtml(inquiry.urdu_name)})` : '';

    card.innerHTML = `
      <div class="bubble-avatar">🤖</div>
      <div class="bubble-content ai-inquiry-content">
        <div class="inquiry-header">
          <span class="inquiry-icon">📊</span>
          <strong>Customer Khata Balance</strong>
        </div>
        <div class="inquiry-body">
          <div class="inquiry-cust-name">
            <strong>${this.escapeHtml(inquiry.customer_name || 'Customer')}</strong> ${urduName}
          </div>
          <div class="inquiry-balance-box">
            <span class="inquiry-bal-label">Outstanding Balance:</span>
            <span class="inquiry-bal-amount ${balanceClass}">
              Rs. ${this.formatPKR(inquiry.current_balance_pkr)}
            </span>
            <span class="inquiry-bal-status">${statusLabel}</span>
          </div>
          <div class="inquiry-note">
            ℹ️ Sirf baqaya balance check kiya gaya hai. Koi transaction darj nahi hui.
          </div>
        </div>
        <div class="inquiry-footer">
          <button type="button" class="btn-action-small btn-action-whatsapp" title="Send WhatsApp Reminder (واٹس ایپ پر میسج بھیجیں)" onclick="UI.sendWhatsAppReminder('${inquiry.customer_id}', event)">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/></svg>
            <span>WhatsApp Reminder</span>
          </button>
          <button type="button" class="btn-action-small" onclick="UI.openCustomerLedger('${inquiry.customer_id}')">
            View Full Ledger (کھاتہ کھولیں) &rarr;
          </button>
        </div>
        <span class="bubble-time">Just now</span>
      </div>
    `;

    thread.appendChild(card);
    thread.scrollTop = thread.scrollHeight;
  },

  /**
   * Render Customer Not Found Card with registration link
   * @param {string} searchTerm
   */
  renderCustomerNotFoundCard(searchTerm = '') {
    const thread = document.getElementById('ai-chat-thread');
    if (!thread) return;

    const card = document.createElement('div');
    card.className = 'ai-bubble incoming ai-card-bubble';
    const termClean = this.escapeHtml(searchTerm || 'Gaahek');

    card.innerHTML = `
      <div class="bubble-avatar">🤖</div>
      <div class="bubble-content ai-notfound-content">
        <div class="notfound-header">
          <span class="notfound-icon">⚠️</span>
          <strong>Customer Khatay Mein Mojood Nahi</strong>
        </div>
        <p class="notfound-text">
          <strong>"${termClean}"</strong> ke naam se koi customer record nahi mila. Naye customer ko pehle register karein, phir unka udhaar ya wasooli darj ho sakegi.
        </p>
        <div class="notfound-actions">
          <button type="button" class="btn-action-small btn-primary-inline" id="btn-quick-add-from-ai">
            + Register "${termClean}" Now
          </button>
        </div>
        <span class="bubble-time">Just now</span>
      </div>
    `;

    thread.appendChild(card);
    thread.scrollTop = thread.scrollHeight;

    const addBtn = card.querySelector('#btn-quick-add-from-ai');
    if (addBtn) {
      addBtn.addEventListener('click', () => {
        this.openAddCustomerModal(searchTerm);
      });
    }
  },

  /**
   * Display floating non-intrusive toast notification
   * @param {string} message 
   * @param {'info' | 'success' | 'warning' | 'error'} type 
   */
  showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    const icon = type === 'success' ? '✓' : (type === 'warning' ? '⚠️' : (type === 'error' ? '❌' : 'ℹ️'));
    toast.innerHTML = `
      <span>${icon}</span>
      <span>${this.escapeHtml(message)}</span>
    `;

    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.3s ease';
      setTimeout(() => toast.remove(), 300);
    }, 3200);
  },

  /**
   * Helper to prevent XSS in dynamic table text
   * @param {string} str
   * @returns {string}
   */
  escapeHtml(str) {
    if (typeof str !== 'string') return String(str ?? '');
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  },

  /**
   * Normalize and validate phone numbers for WhatsApp click-to-chat links
   * Accepts Pakistani local formats (03001234567, 0300-1234567), international (+92..., 0092...)
   * Returns valid E.164-compatible digit string without leading plus or zeroes, or null if invalid
   * @param {string} rawPhone
   * @returns {string|null}
   */
  formatPhoneForWhatsApp(rawPhone) {
    if (!rawPhone || typeof rawPhone !== 'string') return null;
    let clean = rawPhone.trim();
    if (!clean || /^(none|null|n\/a|-)$/i.test(clean)) return null;

    // Strip leading + or 00 international prefixes
    clean = clean.replace(/^\+/, '').replace(/^00/, '');
    // Strip all non-digit characters (spaces, dashes, parentheses, dots)
    clean = clean.replace(/\D/g, '');

    // Normalize Pakistani mobile format (03xx-xxxxxxx -> 923xxxxxxxxx)
    if (/^03\d{9}$/.test(clean)) {
      clean = '92' + clean.slice(1);
    }

    // Standard E.164 phone numbers must be between 10 and 15 digits
    if (!/^\d{10,15}$/.test(clean)) {
      return null;
    }

    // Guard against dummy repetitive numbers (e.g. 00000000000, 11111111111)
    if (/^(\d)\1+$/.test(clean)) {
      return null;
    }

    return clean;
  },

  /**
   * Generate polite payment reminder message containing customer name, store name, and balance in PKR
   * @param {Object} params
   * @param {string} params.customerName
   * @param {number|string} params.balancePKR
   * @param {string} [params.storeName]
   * @returns {string}
   */
  generateWhatsAppReminderMessage({ customerName, balancePKR, storeName = 'Khata Kiryana Store' } = {}) {
    const formattedBalance = typeof balancePKR === 'number'
      ? this.formatPKR(balancePKR)
      : (balancePKR != null ? String(balancePKR) : '0.00');

    const name = customerName && String(customerName).trim() ? String(customerName).trim() : 'Mohtaram Gāhak';
    const store = storeName && String(storeName).trim() ? String(storeName).trim() : 'Khata Kiryana Store';

    return `Assalam-o-Alaikum ${name} Sahab,\n\nUmeed hai aap khairyat se honge. Yeh ${store} ki janib se aapke khate ke baqaya jaat ka reminder hai.\n\nAapka kul baqaya udhaar: Rs. ${formattedBalance}\n\nBarah-e-karam jab bhi sahulat ho, baqaya raqam ada farma dein.\nShukriya!\n- ${store}`;
  },

  /**
   * Build complete wa.me click-to-chat URL with URL-encoded message
   * @param {string} phone
   * @param {string} message
   * @returns {string|null}
   */
  buildWhatsAppUrl(phone, message) {
    const validPhone = this.formatPhoneForWhatsApp(phone);
    if (!validPhone) return null;
    const encodedMessage = encodeURIComponent(message || '');
    return `https://wa.me/${validPhone}?text=${encodedMessage}`;
  },

  /**
   * Trigger WhatsApp payment reminder for a customer
   * Verifies valid phone number, presents error toast if invalid, and opens wa.me URL in new window/tab
   * The shopkeeper reviews the pre-filled reminder and manually presses Send in WhatsApp
   * @param {Object|string} [customerOrId]
   * @param {Event} [event]
   * @returns {boolean}
   */
  sendWhatsAppReminder(customerOrId, event) {
    if (event && typeof event.stopPropagation === 'function') {
      event.stopPropagation();
    }

    let customer = null;
    if (customerOrId && typeof customerOrId === 'object') {
      customer = customerOrId;
    } else if (customerOrId != null && Array.isArray(this.customers)) {
      customer = this.customers.find(c => String(c.id) === String(customerOrId));
    }

    // Fall back to active customer from ledger modal if customer not yet resolved
    if (!customer) {
      customer = this.activeCustomer;
    }

    if (!customer) {
      this.showToast('Customer information not found (گاہک کی معلومات دستیاب نہیں ہیں)', 'error');
      return false;
    }

    const customerName = customer.name || 'Customer';
    const validPhone = this.formatPhoneForWhatsApp(customer.phone);

    if (!validPhone) {
      const phoneDisplay = customer.phone ? ` ("${customer.phone}")` : '';
      this.showToast(`Cannot send WhatsApp reminder: ${customerName} has no valid phone number registered${phoneDisplay} (گاہک کا فون نمبر درست نہیں ہے).`, 'error');
      return false;
    }

    const balanceNum = Number(customer.balance) || 0;
    const message = this.generateWhatsAppReminderMessage({
      customerName: customer.name,
      balancePKR: balanceNum,
      storeName: 'Khata Kiryana Store'
    });

    const url = this.buildWhatsAppUrl(validPhone, message);
    if (!url) {
      this.showToast('Failed to generate WhatsApp reminder link.', 'error');
      return false;
    }

    // Open WhatsApp in a new tab; shopkeeper manually reviews and presses Send in WhatsApp
    if (typeof window !== 'undefined' && typeof window.open === 'function') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
    this.showToast(`Opening WhatsApp reminder for ${customerName}...`, 'info');
    return true;
  }
};
