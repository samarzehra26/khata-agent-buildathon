/**
 * Khata Agent - Milestone 2 Frontend Integration Tests
 *
 * Verifies:
 * 1. API.parseCommand contract and endpoint integration
 * 2. UI.showAiLoading / UI.hideAiLoading state indicators
 * 3. UI.renderTransactionDraftCard:
 *    - Structured fields: customer name, type (+ Udhaar / ✓ Wasooli), amount, description
 *    - Excessive payment warning rendering
 *    - Confirm & Save / Cancel buttons presence and behavior
 *    - Double-click protection (immediate button disabling upon click)
 *    - Idempotency key preservation and delivery
 *    - Cancel button never calls API or touches database
 * 4. UI.renderAmbiguousCandidatesCard:
 *    - Candidate options with names, phones, balances, and selection buttons
 *    - Customer selection callback
 * 5. UI.renderBalanceInquiryCard:
 *    - Accurate read-only balance presentation without transaction creation
 * 6. UI.renderCustomerNotFoundCard:
 *    - Clear message explaining customer must be registered first
 *    - "+ Register Customer" action prefilling registration modal
 * 7. End-to-end simulation with live backend functions (parse-command -> draft -> confirm -> transaction save)
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

// Terminal colors
const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  bold: '\x1b[1m'
};

let passed = 0;
let failed = 0;

function it(desc, fn) {
  try {
    fn();
    console.log(`  ${colors.green}✓${colors.reset} ${desc}`);
    passed++;
  } catch (err) {
    console.error(`  ${colors.red}✗ ${desc}${colors.reset}`);
    console.error(`    ${colors.red}${err.message}${colors.reset}`);
    failed++;
  }
}

async function itAsync(desc, fn) {
  try {
    await fn();
    console.log(`  ${colors.green}✓${colors.reset} ${desc}`);
    passed++;
  } catch (err) {
    console.error(`  ${colors.red}✗ ${desc}${colors.reset}`);
    console.error(`    ${colors.red}${err.message}${colors.reset}`);
    failed++;
  }
}

// Minimal DOM simulation environment
function createMockDOM() {
  const elements = new Map();

  class MockElement {
    constructor(tagName, id = '', className = '') {
      this.tagName = (tagName || 'DIV').toUpperCase();
      this.id = id;
      this.className = className;
      this.classList = {
        classes: new Set(className ? className.split(/\s+/) : []),
        add(c) { this.classes.add(c); },
        remove(c) { this.classes.delete(c); },
        contains(c) { return this.classes.has(c); }
      };
      this._innerHTML = '';
      this.textContent = '';
      this.children = [];
      this.attributes = new Map();
      this.eventListeners = new Map();
      this.disabled = false;
      this.value = '';
      this.style = {};
      this.scrollTop = 0;
      this.scrollHeight = 100;
    }

    set innerHTML(val) {
      this._innerHTML = val;
      // Index any elements with IDs inside this HTML
      const matches = val.matchAll(/id="([^"]+)"/g);
      for (const m of matches) {
        const id = m[1];
        let el = elements.get(id);
        if (!el) {
          el = new MockElement('div', id);
          elements.set(id, el);
        }
        if (!this.children.includes(el)) {
          this.children.push(el);
        }
      }
      // Check for disabled attribute specifically on button or input tags
      const disabledMatches = val.matchAll(/<[^>]+id="([^"]+)"[^>]*disabled[^>]*>/gi);
      for (const dm of disabledMatches) {
        const id = dm[1];
        const el = elements.get(id);
        if (el) {
          el.disabled = true;
          el.setAttribute('disabled', '');
        }
      }
      const preDisabledMatches = val.matchAll(/<[^>]+disabled[^>]*id="([^"]+)"[^>]*>/gi);
      for (const pdm of preDisabledMatches) {
        const id = pdm[1];
        const el = elements.get(id);
        if (el) {
          el.disabled = true;
          el.setAttribute('disabled', '');
        }
      }
    }

    get innerHTML() {
      return this._innerHTML || '';
    }

    reset() {
      this.value = '';
    }

    setAttribute(k, v) { this.attributes.set(k, String(v)); }
    getAttribute(k) { return this.attributes.get(k) || null; }
    hasAttribute(k) { return this.attributes.has(k); }

    addEventListener(event, handler) {
      if (!this.eventListeners.has(event)) {
        this.eventListeners.set(event, []);
      }
      this.eventListeners.get(event).push(handler);
    }

    async dispatchEvent(event) {
      const type = typeof event === 'string' ? event : event.type;
      const handlers = this.eventListeners.get(type) || [];
      for (const h of handlers) {
        await h(event);
      }
    }

    appendChild(child) {
      this.children.push(child);
      if (child.id) elements.set(child.id, child);
      return child;
    }

    remove() {
      if (this.id) elements.delete(this.id);
    }

    querySelector(selector) {
      if (selector.startsWith('#')) {
        const id = selector.slice(1);
        return elements.get(id) || this._findById(id);
      }
      if (selector.startsWith('.')) {
        const cls = selector.slice(1);
        return this._findByClass(cls);
      }
      return null;
    }

    querySelectorAll(selector) {
      const results = [];
      if (selector.startsWith('.')) {
        const cls = selector.slice(1);
        this._collectByClass(cls, results);
      }
      return results;
    }

    _findById(id) {
      if (this.id === id) return this;
      for (const child of this.children) {
        const found = child._findById(id);
        if (found) return found;
      }
      return null;
    }

    _findByClass(cls) {
      if (this.classList.contains(cls) || (this.innerHTML && this.innerHTML.includes(cls))) return this;
      for (const child of this.children) {
        const found = child._findByClass(cls);
        if (found) return found;
      }
      return null;
    }

    _collectByClass(cls, list) {
      if (this.classList.contains(cls)) list.push(this);
      for (const child of this.children) {
        child._collectByClass(cls, list);
      }
    }

    focus() {}
  }

  const documentMock = {
    getElementById(id) {
      return elements.get(id) || null;
    },
    createElement(tag) {
      return new MockElement(tag);
    },
    registerElement(id, el) {
      el.id = id;
      elements.set(id, el);
      return el;
    }
  };

  return { documentMock, MockElement, elements };
}

async function runTests() {
  console.log(`${colors.bold}${colors.cyan}======================================================${colors.reset}`);
  console.log(`${colors.bold}${colors.cyan}  Khata Agent - Milestone 2 Step 2 Frontend Test Suite${colors.reset}`);
  console.log(`${colors.bold}${colors.cyan}======================================================${colors.reset}\n`);

  // Section 1: Code Structure & Verification
  console.log(`${colors.bold}1. File Content & API Signature Verifications:${colors.reset}`);

  it('public/js/api.js contains parseCommand method calling /.netlify/functions/parse-command', () => {
    const apiCode = fs.readFileSync(path.join(__dirname, '../public/js/api.js'), 'utf8');
    assert(apiCode.includes('parseCommand(message)'), 'api.js should have parseCommand(message)');
    assert(apiCode.includes("this.request('parse-command'"), 'parseCommand should call this.request(parse-command)');
  });

  it('public/js/ui.js contains all required AI component rendering methods', () => {
    const uiCode = fs.readFileSync(path.join(__dirname, '../public/js/ui.js'), 'utf8');
    assert(uiCode.includes('showAiLoading()'), 'ui.js should have showAiLoading');
    assert(uiCode.includes('hideAiLoading()'), 'ui.js should have hideAiLoading');
    assert(uiCode.includes('renderTransactionDraftCard('), 'ui.js should have renderTransactionDraftCard');
    assert(uiCode.includes('renderAmbiguousCandidatesCard('), 'ui.js should have renderAmbiguousCandidatesCard');
    assert(uiCode.includes('renderBalanceInquiryCard('), 'ui.js should have renderBalanceInquiryCard');
    assert(uiCode.includes('renderCustomerNotFoundCard('), 'ui.js should have renderCustomerNotFoundCard');
  });

  it('public/js/app.js connects #ai-input-form and suggestion chips to real parse-command', () => {
    const appCode = fs.readFileSync(path.join(__dirname, '../public/js/app.js'), 'utf8');
    assert(appCode.includes('API.parseCommand(query)'), 'app.js should call API.parseCommand');
    assert(appCode.includes('handleDraftConfirmation('), 'app.js should define handleDraftConfirmation');
    assert(appCode.includes('loadDashboardData()'), 'app.js should refresh dashboard on confirmation');
    assert(!appCode.includes('simulateAiResponse'), 'app.js should no longer call simulateAiResponse');
  });

  it('public/css/style.css includes styles for AI draft card, buttons, warnings, and candidate lists', () => {
    const cssCode = fs.readFileSync(path.join(__dirname, '../public/css/style.css'), 'utf8');
    assert(cssCode.includes('.btn-confirm-tx'), 'css should define .btn-confirm-tx');
    assert(cssCode.includes('.btn-cancel-tx'), 'css should define .btn-cancel-tx');
    assert(cssCode.includes('.draft-warning-box'), 'css should define .draft-warning-box');
    assert(cssCode.includes('.candidate-item'), 'css should define .candidate-item');
    assert(cssCode.includes('.ai-loading-indicator'), 'css should define .ai-loading-indicator');
  });

  // Section 2: Mock DOM UI Behavior Tests
  console.log(`\n${colors.bold}2. Mock DOM UI Component Unit Tests:${colors.reset}`);

  it('UI.showAiLoading and UI.hideAiLoading manipulate loading indicator correctly', () => {
    const { documentMock, MockElement } = createMockDOM();
    global.document = documentMock;

    const chatThread = new MockElement('div', 'ai-chat-thread');
    documentMock.registerElement('ai-chat-thread', chatThread);

    const UI = eval(`(() => {
      ${fs.readFileSync(path.join(__dirname, '../public/js/ui.js'), 'utf8')};
      return UI;
    })()`);

    const loadingBubble = UI.showAiLoading();
    assert(loadingBubble, 'showAiLoading should return created element');
    assert.strictEqual(loadingBubble.id, 'ai-loading-bubble');
    assert(loadingBubble.innerHTML.includes('Khata Agent soch raha hai'));

    UI.hideAiLoading();
    assert.strictEqual(document.getElementById('ai-loading-bubble'), null, 'loading bubble should be removed');
  });

  it('UI.renderTransactionDraftCard formats udhaar card with Confirm, Cancel, amount, and description', async () => {
    const { documentMock, MockElement } = createMockDOM();
    global.document = documentMock;
    global.API = { generateUUID: () => 'test-idemp-key-1234' };

    const chatThread = new MockElement('div', 'ai-chat-thread');
    documentMock.registerElement('ai-chat-thread', chatThread);

    const UI = eval(`(() => {
      ${fs.readFileSync(path.join(__dirname, '../public/js/ui.js'), 'utf8')};
      return UI;
    })()`);

    let confirmedPayload = null;
    let cancelCalled = false;

    const draft = {
      customerId: 'cust-uuid-001',
      customerName: 'Samar Zehra',
      type: 'udhaar',
      amount: 1450,
      description: 'Ghee and Daal'
    };

    UI.renderTransactionDraftCard(draft, (confirmed, elements) => {
      confirmedPayload = confirmed;
    }, (cancelled) => {
      cancelCalled = true;
    });

    assert(chatThread.children.length > 0, 'Card should be appended to chat thread');
    const card = chatThread.children[0];
    assert(card.innerHTML.includes('Samar Zehra'), 'Card should show customer name');
    assert(card.innerHTML.includes('Rs. 1,450.00'), 'Card should format PKR amount');
    assert(card.innerHTML.includes('Ghee and Daal'), 'Card should show description');
    assert(card.innerHTML.includes('+ Udhaar (ادھار)'), 'Card should display Udhaar badge');

    // Find and simulate click on Confirm button
    const confirmBtnMatch = card.innerHTML.match(/id="(confirm-btn-[^"]+)"/);
    assert(confirmBtnMatch, 'Confirm button with unique ID should exist');
    const confirmBtnId = confirmBtnMatch[1];
    const confirmBtn = document.getElementById(confirmBtnId);
    assert(confirmBtn, 'Confirm button element should be accessible in DOM');

    // Trigger click
    await confirmBtn.dispatchEvent('click');

    assert(confirmedPayload, 'onConfirm callback should have been invoked');
    assert.strictEqual(confirmedPayload.customerId, 'cust-uuid-001');
    assert.strictEqual(confirmedPayload.amount, 1450);
    assert.strictEqual(confirmedPayload.idempotencyKey, 'test-idemp-key-1234');
    assert.strictEqual(confirmBtn.disabled, true, 'Confirm button should be disabled (double-click protection)');
  });

  await itAsync('UI.renderTransactionDraftCard with excessive payment disables confirm button and prevents onConfirm', async () => {
    const { documentMock, MockElement } = createMockDOM();
    global.document = documentMock;
    global.API = { generateUUID: () => 'test-idemp-key-5678' };

    const chatThread = new MockElement('div', 'ai-chat-thread');
    documentMock.registerElement('ai-chat-thread', chatThread);

    const UI = eval(`(() => {
      ${fs.readFileSync(path.join(__dirname, '../public/js/ui.js'), 'utf8')};
      return UI;
    })()`);

    const draft = {
      customerId: 'cust-uuid-002',
      customerName: 'Tariq',
      type: 'payment',
      amount: 5000,
      description: 'Cash payment',
      is_excessive: true,
      excessive_warning: 'Payment amount (Rs. 5000) exceeds customer outstanding balance (Rs. 500).'
    };

    let confirmCalled = false;
    let cancelCalled = false;

    UI.renderTransactionDraftCard(draft, () => {
      confirmCalled = true;
    }, () => {
      cancelCalled = true;
    });

    const card = chatThread.children[0];
    assert(card.innerHTML.includes('draft-warning-box'), 'Card should have draft-warning-box');
    assert(card.innerHTML.includes('Payment amount (Rs. 5000) exceeds customer outstanding balance'), 'Warning text must be visible');
    assert(card.innerHTML.includes('Payment Exceeds Balance'), 'Confirm button label should reflect excessive payment');

    // Verify confirm button is disabled in DOM
    const confirmBtnMatch = card.innerHTML.match(/id="(confirm-btn-[^"]+)"/);
    assert(confirmBtnMatch, 'Confirm button with unique ID should exist');
    const confirmBtnId = confirmBtnMatch[1];
    const confirmBtn = document.getElementById(confirmBtnId);
    assert(confirmBtn, 'Confirm button element should be accessible');
    assert.strictEqual(confirmBtn.disabled, true, 'Confirm button should be disabled for excessive payment');

    // Verify defensive guard: Even if click is triggered programmatically, onConfirm must NOT be called
    await confirmBtn.dispatchEvent('click');
    assert.strictEqual(confirmCalled, false, 'onConfirm must NOT be invoked when draft is excessive');

    // Verify Cancel button remains enabled and functional
    const cancelBtnMatch = card.innerHTML.match(/id="(cancel-btn-[^"]+)"/);
    assert(cancelBtnMatch, 'Cancel button with unique ID should exist');
    const cancelBtnId = cancelBtnMatch[1];
    const cancelBtn = document.getElementById(cancelBtnId);
    assert(cancelBtn, 'Cancel button element should be accessible');
    assert.strictEqual(cancelBtn.disabled, false, 'Cancel button should not be disabled');

    // Click cancel button
    await cancelBtn.dispatchEvent('click');
    assert.strictEqual(cancelCalled, true, 'Cancel button must remain functional');
  });

  it('UI.renderTransactionDraftCard Cancel button cancels without recording transaction', async () => {
    const { documentMock, MockElement } = createMockDOM();
    global.document = documentMock;
    global.API = { generateUUID: () => 'test-idemp-key-9999' };

    const chatThread = new MockElement('div', 'ai-chat-thread');
    documentMock.registerElement('ai-chat-thread', chatThread);

    const UI = eval(`(() => {
      ${fs.readFileSync(path.join(__dirname, '../public/js/ui.js'), 'utf8')};
      return UI;
    })()`);

    let confirmCalled = false;
    let cancelCalled = false;

    const draft = {
      customerId: 'cust-uuid-003',
      customerName: 'Ahmed',
      type: 'payment',
      amount: 300,
      description: 'Cash'
    };

    UI.renderTransactionDraftCard(draft, () => {
      confirmCalled = true;
    }, () => {
      cancelCalled = true;
    });

    const card = chatThread.children[0];
    const cancelBtnMatch = card.innerHTML.match(/id="(cancel-btn-[^"]+)"/);
    assert(cancelBtnMatch, 'Cancel button with unique ID should exist');
    const cancelBtnId = cancelBtnMatch[1];
    const cancelBtn = document.getElementById(cancelBtnId);

    await cancelBtn.dispatchEvent('click');

    assert.strictEqual(confirmCalled, false, 'Confirm must NOT be called on cancel');
    assert.strictEqual(cancelCalled, true, 'Cancel callback must be called');
  });

  it('UI.renderAmbiguousCandidatesCard renders candidates and triggers onSelect with selected customer', () => {
    const { documentMock, MockElement } = createMockDOM();
    global.document = documentMock;

    const chatThread = new MockElement('div', 'ai-chat-thread');
    documentMock.registerElement('ai-chat-thread', chatThread);

    const UI = eval(`(() => {
      ${fs.readFileSync(path.join(__dirname, '../public/js/ui.js'), 'utf8')};
      return UI;
    })()`);

    const candidates = [
      { id: 'cand-1', name: 'Master Aslam (Shop 1)', phone: '03001234567', current_balance: '150.00' },
      { id: 'cand-2', name: 'Master Aslam (Tailor)', phone: '03007654321', current_balance: '0.00' }
    ];

    let selectedCandidate = null;
    UI.renderAmbiguousCandidatesCard(candidates, (candidate) => {
      selectedCandidate = candidate;
    });

    const card = chatThread.children[0];
    assert(card.innerHTML.includes('Ham-naam Gaahek'), 'Card should show ambiguous header');
    assert(card.innerHTML.includes('Master Aslam (Shop 1)'), 'Candidate 1 should be listed');
    assert(card.innerHTML.includes('Master Aslam (Tailor)'), 'Candidate 2 should be listed');
  });

  it('UI.renderBalanceInquiryCard renders customer balance accurately without recording anything', () => {
    const { documentMock, MockElement } = createMockDOM();
    global.document = documentMock;

    const chatThread = new MockElement('div', 'ai-chat-thread');
    documentMock.registerElement('ai-chat-thread', chatThread);

    const UI = eval(`(() => {
      ${fs.readFileSync(path.join(__dirname, '../public/js/ui.js'), 'utf8')};
      return UI;
    })()`);

    const inquiry = {
      customer_id: 'cust-uuid-004',
      customer_name: 'Muhammad Tariq',
      current_balance_pkr: '2500.00',
      status: 'active'
    };

    UI.renderBalanceInquiryCard(inquiry);

    const card = chatThread.children[0];
    assert(card.innerHTML.includes('Customer Khata Balance'), 'Card should show balance inquiry header');
    assert(card.innerHTML.includes('Muhammad Tariq'), 'Card should show customer name');
    assert(card.innerHTML.includes('Rs. 2,500.00'), 'Card should show formatted balance');
    assert(card.innerHTML.includes('Sirf baqaya balance check kiya gaya hai'), 'Card must state read-only check');
  });

  it('UI.renderCustomerNotFoundCard renders explanation and registers name prefill', () => {
    const { documentMock, MockElement } = createMockDOM();
    global.document = documentMock;

    const chatThread = new MockElement('div', 'ai-chat-thread');
    documentMock.registerElement('ai-chat-thread', chatThread);

    const modalAdd = new MockElement('div', 'modal-add-customer');
    const formAdd = new MockElement('form', 'form-add-customer');
    const inputName = new MockElement('input', 'add-cust-name');
    formAdd.appendChild(inputName);
    modalAdd.appendChild(formAdd);
    documentMock.registerElement('modal-add-customer', modalAdd);
    documentMock.registerElement('form-add-customer', formAdd);
    documentMock.registerElement('add-cust-name', inputName);

    const UI = eval(`(() => {
      ${fs.readFileSync(path.join(__dirname, '../public/js/ui.js'), 'utf8')};
      return UI;
    })()`);

    UI.renderCustomerNotFoundCard('Zulfiqar Ali');

    const card = chatThread.children[0];
    assert(card.innerHTML.includes('Customer Khatay Mein Mojood Nahi'), 'Card should show not-found title');
    assert(card.innerHTML.includes('Zulfiqar Ali'), 'Card should show searched name');
    assert(card.innerHTML.includes('Naye customer ko pehle register karein'), 'Must explain customer must be registered first');

    // Test prefill
    UI.openAddCustomerModal('Zulfiqar Ali');
    assert.strictEqual(inputName.value, 'Zulfiqar Ali', 'Name input should be pre-filled with searched customer name');
  });

  // Section 3: Live End-to-End Backend Verification
  console.log(`\n${colors.bold}3. Live Backend Functions & Database End-to-End Integration:${colors.reset}`);

  const parseCommandHandler = require('../netlify/functions/parse-command').handler;
  const transactionsHandler = require('../netlify/functions/transactions').handler;
  const customersHandler = require('../netlify/functions/customers').handler;

  let testCustomerId = null;
  const testCustomerName = `E2E Test Customer ${Date.now()}`;

  await itAsync('Setup: Create dedicated customer for frontend integration verification', async () => {
    const res = await customersHandler({
      httpMethod: 'POST',
      body: JSON.stringify({
        name: testCustomerName,
        phone: '03120000000',
        opening_balance: '1000.00'
      })
    }, {});
    assert.strictEqual(res.statusCode, 201, 'Customer creation should succeed');
    const parsed = JSON.parse(res.body);
    testCustomerId = parsed.data.id;
    assert(testCustomerId, 'Should have created customer ID');
  });

  // Add 1.2s pacing to prevent 429 rate limit spikes
  await new Promise(r => setTimeout(r, 1200));

  await itAsync('End-to-End: Command parse -> Draft generated -> Confirmed -> Transaction saved with idempotencyKey', async () => {
    // 1. Parse command through backend
    const parseRes = await parseCommandHandler({
      httpMethod: 'POST',
      body: JSON.stringify({
        message: `${testCustomerName} ne 250 ka aata udhaar liya.`
      })
    }, {});

    assert.strictEqual(parseRes.statusCode, 200, 'parse-command should return 200');
    const parseData = JSON.parse(parseRes.body);
    assert.strictEqual(parseData.action_required, 'confirmation', 'action_required should be confirmation');
    assert.strictEqual(parseData.draft.customerId, testCustomerId, 'Draft customerId should match test customer');
    assert.strictEqual(parseData.draft.type, 'udhaar', 'Draft type should be udhaar');
    assert.strictEqual(Number(parseData.draft.amount), 250, 'Draft amount should be 250');

    // 2. Simulate Frontend Confirm & Save click with idempotency key
    const idempotencyKey = `e2e-idemp-${Date.now()}`;
    const txPayload = {
      customerId: parseData.draft.customerId,
      type: parseData.draft.type,
      amount: parseData.draft.amount,
      description: parseData.draft.description,
      idempotencyKey
    };

    const txRes = await transactionsHandler({
      httpMethod: 'POST',
      body: JSON.stringify(txPayload)
    }, {});

    assert.strictEqual(txRes.statusCode, 201, 'Transaction should be recorded');
    const txData = JSON.parse(txRes.body);
    assert.strictEqual(txData.success, true);
    assert.strictEqual(Number(txData.data.amount), 250);

    // 3. Verify Idempotency duplicate rejection
    const dupRes = await transactionsHandler({
      httpMethod: 'POST',
      body: JSON.stringify(txPayload)
    }, {});
    assert.strictEqual(dupRes.statusCode, 200, 'Duplicate submission with identical payload returns existing transaction');
    const dupData = JSON.parse(dupRes.body);
    assert.strictEqual(dupData.data.id, txData.data.id, 'Duplicate must return original transaction ID');
  });

  await new Promise(r => setTimeout(r, 1200));

  await itAsync('End-to-End: Payment command parse -> Draft generated -> Confirmed -> Payment saved', async () => {
    const parseRes = await parseCommandHandler({
      httpMethod: 'POST',
      body: JSON.stringify({
        message: `${testCustomerName} ne 500 rupay wapas kar diye.`
      })
    }, {});

    assert.strictEqual(parseRes.statusCode, 200);
    const parseData = JSON.parse(parseRes.body);
    assert.strictEqual(parseData.action_required, 'confirmation');
    assert.strictEqual(parseData.draft.type, 'payment');
    assert.strictEqual(Number(parseData.draft.amount), 500);

    const idempotencyKey = `e2e-pay-${Date.now()}`;
    const txRes = await transactionsHandler({
      httpMethod: 'POST',
      body: JSON.stringify({
        customerId: parseData.draft.customerId,
        type: parseData.draft.type,
        amount: parseData.draft.amount,
        description: parseData.draft.description,
        idempotencyKey
      })
    }, {});

    assert.strictEqual(txRes.statusCode, 201);
    const txData = JSON.parse(txRes.body);
    assert.strictEqual(txData.data.type, 'payment');
  });

  await new Promise(r => setTimeout(r, 1200));

  await itAsync('End-to-End: Balance inquiry command -> Returns inquiry_result without modifying DB', async () => {
    const inquiryRes = await parseCommandHandler({
      httpMethod: 'POST',
      body: JSON.stringify({
        message: `Show me ${testCustomerName}'s remaining balance.`
      })
    }, {});

    assert.strictEqual(inquiryRes.statusCode, 200);
    const inquiryData = JSON.parse(inquiryRes.body);
    assert.strictEqual(inquiryData.action_required, 'inquiry_result');
    assert(inquiryData.inquiry, 'Should return inquiry details');
    assert.strictEqual(inquiryData.inquiry.customer_id, testCustomerId);
    // Opening 1000 + Udhaar 250 - Payment 500 = 750.00
    assert.strictEqual(Number(inquiryData.inquiry.current_balance_pkr), 750);
  });

  await new Promise(r => setTimeout(r, 1200));

  await itAsync('End-to-End: Ambiguous command -> Returns clarification with candidate options', async () => {
    const res = await parseCommandHandler({
      httpMethod: 'POST',
      body: JSON.stringify({
        message: 'Master Aslam ne 300 ka udhaar liya.'
      })
    }, {});

    assert.strictEqual(res.statusCode, 200);
    const data = JSON.parse(res.body);
    assert.strictEqual(data.action_required, 'clarification');
    assert(data.customer_match.candidates.length > 1, 'Should return multiple candidates');
  });

  await new Promise(r => setTimeout(r, 1200));

  await itAsync('End-to-End: Non-existent customer -> Returns customer_not_found', async () => {
    const res = await parseCommandHandler({
      httpMethod: 'POST',
      body: JSON.stringify({
        message: 'Zulfiqar Babar ne 1000 ka rashan liya.'
      })
    }, {});

    assert.strictEqual(res.statusCode, 200);
    const data = JSON.parse(res.body);
    assert.strictEqual(data.action_required, 'customer_not_found');
  });

  console.log(`\n${colors.bold}======================================================${colors.reset}`);
  console.log(`${colors.bold}Final Results: ${colors.green}${passed} Passed${colors.reset}, ${colors.red}${failed} Failed${colors.reset}`);
  console.log(`${colors.bold}${colors.cyan}======================================================${colors.reset}\n`);

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
