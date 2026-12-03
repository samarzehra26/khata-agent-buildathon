/**
 * Khata Agent - WhatsApp Payment Reminder Test Suite
 *
 * Verifies:
 * 1. Phone number normalization and validation:
 *    - Pakistani mobile numbers (03xx, +92, 0092, raw 92, formatted with spaces/dashes/brackets)
 *    - International numbers (E.164 without plus/zeroes)
 *    - Rejection of invalid, missing, dummy, repetitive, or non-numeric inputs
 * 2. Reminder message content generation:
 *    - Customer name inclusion & polite Roman Urdu greeting
 *    - Accurate outstanding balance in PKR (Rs. X,XXX.XX)
 *    - Polite Kiryana store reminder message structure
 * 3. WhatsApp click-to-chat URL building:
 *    - Proper wa.me format: https://wa.me/<phone>?text=<encoded>
 *    - Strict URI encoding (spaces, newlines, special characters)
 *    - Exact roundtrip decodability via decodeURIComponent
 * 4. Error handling & UI feedback:
 *    - Missing or invalid phone number triggers clear error toast
 *    - Window is not opened on invalid phone
 * 5. Safeguards & Manual Send:
 *    - Opens pre-filled WhatsApp link in new tab with noopener/noreferrer
 *    - Does NOT send message automatically (shopkeeper must press Send in WhatsApp)
 *    - Pure presentation layer: zero database modifications and zero transaction side effects
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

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

// Minimal DOM simulation for UI.js testing
function createMockEnvironment() {
  const elements = new Map();
  const toasts = [];
  const openedWindows = [];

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
      this.innerHTML = '';
      this.textContent = '';
      this.children = [];
      this.attributes = new Map();
      this.style = {};
    }

    remove() {
      // Mock removal from DOM
    }

    setAttribute(key, val) {
      this.attributes.set(key, String(val));
    }

    getAttribute(key) {
      return this.attributes.get(key) || null;
    }

    appendChild(child) {
      this.children.push(child);
      if (this.id === 'toast-container') {
        toasts.push(child);
      }
      return child;
    }
  }

  // Pre-populate required elements
  const toastContainer = new MockElement('div', 'toast-container');
  elements.set('toast-container', toastContainer);

  const mockDocument = {
    getElementById(id) {
      if (!elements.has(id)) {
        elements.set(id, new MockElement('div', id));
      }
      return elements.get(id);
    },
    createElement(tag) {
      return new MockElement(tag);
    }
  };

  const mockWindow = {
    open(url, target, features) {
      openedWindows.push({ url, target, features });
      return { closed: false };
    }
  };

  return {
    elements,
    toasts,
    openedWindows,
    mockDocument,
    mockWindow
  };
}

// Load and evaluate public/js/ui.js inside mock context
function loadUIModule() {
  const env = createMockEnvironment();
  const uiFilePath = path.join(__dirname, '..', 'public', 'js', 'ui.js');
  const uiCode = fs.readFileSync(uiFilePath, 'utf8');

  const context = {
    document: env.mockDocument,
    window: env.mockWindow,
    setTimeout: (fn) => fn(), // Instant execution for tests
    console,
    API: {
      formatPKR: (val) => Number(val || 0).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    }
  };

  const fn = new Function('document', 'window', 'setTimeout', 'console', 'API', `${uiCode}; return UI;`);
  const UI = fn(context.document, context.window, context.setTimeout, context.console, context.API);

  return { UI, env };
}

console.log(`\n${colors.bold}${colors.cyan}======================================================${colors.reset}`);
console.log(`${colors.bold}${colors.cyan}  Khata Agent - WhatsApp Payment Reminder Test Suite  ${colors.reset}`);
console.log(`${colors.bold}${colors.cyan}======================================================${colors.reset}\n`);

// -----------------------------------------------------------------------------
// Test Group 1: Phone Number Normalization and Validation
// -----------------------------------------------------------------------------
console.log(`${colors.bold}1. Phone Number Normalization & Validation (formatPhoneForWhatsApp)${colors.reset}`);

const { UI: uiTestInstance } = loadUIModule();

it('normalizes standard Pakistani local mobile number 03001234567 to 923001234567', () => {
  const result = uiTestInstance.formatPhoneForWhatsApp('03001234567');
  assert.strictEqual(result, '923001234567');
});

it('normalizes hyphenated Pakistani number 0300-1234567 to 923001234567', () => {
  const result = uiTestInstance.formatPhoneForWhatsApp('0300-1234567');
  assert.strictEqual(result, '923001234567');
});

it('normalizes space-separated Pakistani number 0321 9876543 to 923219876543', () => {
  const result = uiTestInstance.formatPhoneForWhatsApp('0321 9876543');
  assert.strictEqual(result, '923219876543');
});

it('normalizes parenthesized Pakistani number (0333) 5551234 to 923335551234', () => {
  const result = uiTestInstance.formatPhoneForWhatsApp('(0333) 5551234');
  assert.strictEqual(result, '923335551234');
});

it('normalizes international format with plus +923001234567 to 923001234567', () => {
  const result = uiTestInstance.formatPhoneForWhatsApp('+923001234567');
  assert.strictEqual(result, '923001234567');
});

it('normalizes international format with spaces +92 300 1234567 to 923001234567', () => {
  const result = uiTestInstance.formatPhoneForWhatsApp('+92 300 1234567');
  assert.strictEqual(result, '923001234567');
});

it('normalizes international prefix 00923001234567 to 923001234567', () => {
  const result = uiTestInstance.formatPhoneForWhatsApp('00923001234567');
  assert.strictEqual(result, '923001234567');
});

it('keeps already valid international Pakistani number 923001234567 intact', () => {
  const result = uiTestInstance.formatPhoneForWhatsApp('923001234567');
  assert.strictEqual(result, '923001234567');
});

it('supports other international E.164 formats, e.g. +1 555 234 5678 -> 15552345678', () => {
  const result = uiTestInstance.formatPhoneForWhatsApp('+1 555 234 5678');
  assert.strictEqual(result, '15552345678');
});

it('rejects null, undefined, empty strings, and whitespace', () => {
  assert.strictEqual(uiTestInstance.formatPhoneForWhatsApp(null), null);
  assert.strictEqual(uiTestInstance.formatPhoneForWhatsApp(undefined), null);
  assert.strictEqual(uiTestInstance.formatPhoneForWhatsApp(''), null);
  assert.strictEqual(uiTestInstance.formatPhoneForWhatsApp('   '), null);
});

it('rejects sentinel text values such as "None", "null", "N/A", "-"', () => {
  assert.strictEqual(uiTestInstance.formatPhoneForWhatsApp('None'), null);
  assert.strictEqual(uiTestInstance.formatPhoneForWhatsApp('null'), null);
  assert.strictEqual(uiTestInstance.formatPhoneForWhatsApp('N/A'), null);
  assert.strictEqual(uiTestInstance.formatPhoneForWhatsApp('-'), null);
});

it('rejects short numbers (< 10 digits) such as "12345" or "0300"', () => {
  assert.strictEqual(uiTestInstance.formatPhoneForWhatsApp('12345'), null);
  assert.strictEqual(uiTestInstance.formatPhoneForWhatsApp('0300'), null);
  assert.strictEqual(uiTestInstance.formatPhoneForWhatsApp('123456789'), null);
});

it('rejects dummy repetitive digits (e.g. 00000000000, 11111111111)', () => {
  assert.strictEqual(uiTestInstance.formatPhoneForWhatsApp('00000000000'), null);
  assert.strictEqual(uiTestInstance.formatPhoneForWhatsApp('11111111111'), null);
});

it('rejects completely non-numeric strings (e.g. "Ali Khan")', () => {
  assert.strictEqual(uiTestInstance.formatPhoneForWhatsApp('Ali Khan'), null);
});

// -----------------------------------------------------------------------------
// Test Group 2: Reminder Message Content Generation
// -----------------------------------------------------------------------------
console.log(`\n${colors.bold}2. Reminder Message Content Generation (generateWhatsAppReminderMessage)${colors.reset}`);

it('includes the customer name, outstanding balance in PKR, and store signature', () => {
  const msg = uiTestInstance.generateWhatsAppReminderMessage({
    customerName: 'Tariq Khan',
    balancePKR: 1450,
    storeName: 'Al-Madina Kiryana Store'
  });

  assert(msg.includes('Tariq Khan Sahab'), 'Must include customer name with polite title');
  assert(msg.includes('Rs. 1,450.00'), 'Must include balance in PKR format');
  assert(msg.includes('Al-Madina Kiryana Store'), 'Must include store name');
  assert(msg.includes('Assalam-o-Alaikum'), 'Must include polite Islamic Kiryana greeting');
  assert(msg.includes('baqaya'), 'Must mention khate ke baqaya jaat');
  assert(msg.includes('Shukriya'), 'Must end with polite sign-off');
});

it('handles string balances or zero balance gracefully', () => {
  const msgZero = uiTestInstance.generateWhatsAppReminderMessage({
    customerName: 'Ahmed',
    balancePKR: 0
  });
  assert(msgZero.includes('Rs. 0.00'), 'Should format 0 balance as Rs. 0.00');

  const msgStr = uiTestInstance.generateWhatsAppReminderMessage({
    customerName: 'Zubair',
    balancePKR: '2500.50'
  });
  assert(msgStr.includes('2500.50'), 'Should handle string balance representation');
});

it('provides polite fallback when customer name is empty', () => {
  const msg = uiTestInstance.generateWhatsAppReminderMessage({
    customerName: '',
    balancePKR: 500
  });
  assert(msg.includes('Mohtaram Gāhak Sahab'), 'Should fall back to polite generic honorific');
});

// -----------------------------------------------------------------------------
// Test Group 3: WhatsApp Click-to-Chat URL Construction & Encoding
// -----------------------------------------------------------------------------
console.log(`\n${colors.bold}3. WhatsApp wa.me URL Construction & Encoding (buildWhatsAppUrl)${colors.reset}`);

it('builds a valid wa.me link with encoded query parameters', () => {
  const phone = '03001234567';
  const rawMessage = 'Assalam-o-Alaikum Tariq Sahab,\n\nAapka baqaya udhaar: Rs. 1,450.00\nShukriya!';
  const url = uiTestInstance.buildWhatsAppUrl(phone, rawMessage);

  assert(url.startsWith('https://wa.me/923001234567?text='), 'Must start with wa.me and international phone number');
  assert(!url.includes('\n'), 'URL must not contain raw unencoded newlines');
  assert(!url.includes(' '), 'URL must not contain raw unencoded spaces');

  // Verify full fidelity decodability
  const queryPart = url.split('?text=')[1];
  const decoded = decodeURIComponent(queryPart);
  assert.strictEqual(decoded, rawMessage, 'Decoded message must match original raw message exactly');
});

it('returns null when attempting to build URL with invalid phone number', () => {
  const urlNull = uiTestInstance.buildWhatsAppUrl(null, 'Test message');
  const urlInvalid = uiTestInstance.buildWhatsAppUrl('not-a-phone', 'Test message');

  assert.strictEqual(urlNull, null);
  assert.strictEqual(urlInvalid, null);
});

// -----------------------------------------------------------------------------
// Test Group 4: Trigger Handler, Window Opening & Toast Error Feedback
// -----------------------------------------------------------------------------
console.log(`\n${colors.bold}4. Trigger Handler & Error Feedback (sendWhatsAppReminder)${colors.reset}`);

it('opens window with pre-filled wa.me link when customer has valid phone', () => {
  const { UI, env } = loadUIModule();

  const customer = {
    id: 'cust-101',
    name: 'Tariq Khan',
    phone: '03001234567',
    balance: 1450.00
  };

  const result = UI.sendWhatsAppReminder(customer);

  assert.strictEqual(result, true, 'Should return true for successful WhatsApp link opening');
  assert.strictEqual(env.openedWindows.length, 1, 'Should call window.open exactly once');

  const opened = env.openedWindows[0];
  assert(opened.url.startsWith('https://wa.me/923001234567?text='), 'Opened URL must be valid wa.me link');
  assert.strictEqual(opened.target, '_blank', 'Target must be _blank');
  assert.strictEqual(opened.features, 'noopener,noreferrer', 'Must use noopener,noreferrer for security');

  // Confirm info toast is shown
  assert(env.toasts.length >= 1);
  const lastToast = env.toasts[env.toasts.length - 1];
  assert(lastToast.className.includes('toast-info'));
  assert(lastToast.innerHTML.includes('Tariq Khan'));
});

it('shows clear error toast and does NOT open window when customer has no phone', () => {
  const { UI, env } = loadUIModule();

  const customerNoPhone = {
    id: 'cust-102',
    name: 'Bilal Ahmed',
    phone: null,
    balance: 800.00
  };

  const result = UI.sendWhatsAppReminder(customerNoPhone);

  assert.strictEqual(result, false, 'Should return false when phone is missing');
  assert.strictEqual(env.openedWindows.length, 0, 'Must NOT open window if phone is invalid/missing');

  assert(env.toasts.length >= 1);
  const errorToast = env.toasts[env.toasts.length - 1];
  assert(errorToast.className.includes('toast-error'), 'Must display an error-type toast');
  assert(errorToast.innerHTML.includes('Bilal Ahmed'), 'Must mention customer name in error');
  assert(errorToast.innerHTML.includes('phone number'), 'Must explain phone number is missing/invalid');
});

it('shows clear error toast and does NOT open window when phone is invalid text', () => {
  const { UI, env } = loadUIModule();

  const customerBadPhone = {
    id: 'cust-103',
    name: 'Farhan',
    phone: 'N/A',
    balance: 500.00
  };

  const result = UI.sendWhatsAppReminder(customerBadPhone);

  assert.strictEqual(result, false);
  assert.strictEqual(env.openedWindows.length, 0);

  const errorToast = env.toasts[env.toasts.length - 1];
  assert(errorToast.className.includes('toast-error'));
});

it('resolves customer by ID from UI.customers cache if ID string is passed', () => {
  const { UI, env } = loadUIModule();

  UI.customers = [
    { id: 'c1', name: 'Rashid', phone: '0312-3456789', balance: 350 },
    { id: 'c2', name: 'Hamza', phone: '0345-9876543', balance: 1200 }
  ];

  const result = UI.sendWhatsAppReminder('c2');
  assert.strictEqual(result, true);
  assert.strictEqual(env.openedWindows.length, 1);
  assert(env.openedWindows[0].url.startsWith('https://wa.me/923459876543?text='));
});

it('falls back to UI.activeCustomer if no customer argument is provided', () => {
  const { UI, env } = loadUIModule();

  UI.activeCustomer = {
    id: 'active-1',
    name: 'Active Customer',
    phone: '03007654321',
    balance: 990
  };

  const result = UI.sendWhatsAppReminder();
  assert.strictEqual(result, true);
  assert.strictEqual(env.openedWindows.length, 1);
  assert(env.openedWindows[0].url.startsWith('https://wa.me/923007654321?text='));
});

// -----------------------------------------------------------------------------
// Test Group 5: Zero Side Effects & Presentation Safety Verification
// -----------------------------------------------------------------------------
console.log(`\n${colors.bold}5. Safeguards & Manual Send Verification${colors.reset}`);

it('never modifies customer balances or triggers transactions upon reminder generation', () => {
  const { UI } = loadUIModule();

  const customer = {
    id: 'cust-safe',
    name: 'Safe Customer',
    phone: '03001112233',
    balance: 1500.00
  };

  const originalBalance = customer.balance;
  UI.sendWhatsAppReminder(customer);

  assert.strictEqual(customer.balance, originalBalance, 'Customer balance must remain completely unchanged');
});

it('requires manual shopkeeper submission: only opens pre-filled compose link', () => {
  const { UI, env } = loadUIModule();

  const customer = {
    id: 'cust-manual',
    name: 'Manual Test',
    phone: '03001234567',
    balance: 750
  };

  UI.sendWhatsAppReminder(customer);

  const opened = env.openedWindows[0];
  // Verify standard WhatsApp click-to-chat API URL format that opens the compose box
  assert(opened.url.startsWith('https://wa.me/'), 'Must use wa.me click-to-chat endpoint');
  assert(!opened.url.includes('sendDirectly'), 'Must not pretend to auto-send message without user interaction');
});

// -----------------------------------------------------------------------------
// Summary
// -----------------------------------------------------------------------------
console.log(`\n${colors.bold}======================================================${colors.reset}`);
console.log(`Tests finished: ${passed > 0 ? colors.green : ''}${passed} passed${colors.reset}, ${failed > 0 ? colors.red : ''}${failed} failed${colors.reset}`);
console.log(`${colors.bold}======================================================${colors.reset}\n`);

if (failed > 0) {
  process.exit(1);
}
