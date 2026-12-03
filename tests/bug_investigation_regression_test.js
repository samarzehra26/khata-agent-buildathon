/**
 * Khata Agent - Bug Fixes Regression Test Suite
 * Tests Bug 1 (Urdu TTS Fallback) and Bug 2 (Intent Disambiguation & Guard)
 */

const assert = require('assert');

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

async function it(desc, fn) {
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

// Mock SpeechSynthesis environment
function createMockTtsEnvironment(mockVoices = []) {
  const spokenUtterances = [];

  class MockSpeechSynthesisUtterance {
    constructor(text) {
      this.text = text;
      this.lang = 'en-US';
      this.voice = null;
      this.rate = 1.0;
      this.pitch = 1.0;
      this.volume = 1.0;
      this.onstart = null;
      this.onend = null;
      this.onerror = null;
    }
  }

  const mockSynth = {
    speaking: false,
    cancel() {
      this.speaking = false;
    },
    getVoices() {
      return mockVoices;
    },
    speak(utterance) {
      this.speaking = true;
      spokenUtterances.push(utterance);
      if (typeof utterance.onstart === 'function') {
        utterance.onstart();
      }
    }
  };

  return {
    mockSynth,
    MockSpeechSynthesisUtterance,
    spokenUtterances
  };
}

async function runTests() {
  console.log(`\n${colors.bold}${colors.cyan}=== KHATA AGENT BUG FIXES REGRESSION TEST SUITE ===${colors.reset}\n`);

  const VoiceAgent = require('../public/js/voice.js');
  const parseHandler = require('../netlify/functions/parse-command.js').handler;
  const { query } = require('../netlify/utils/db.js');

  // Insert a dedicated test customer for full end-to-end confirmation matching
  const testCustomerName = 'Ali Tester';
  const testUrduName = 'علی ٹیسٹر';
  const testPhone = '03009998877';
  let createdCustomerId = null;

  try {
    await query(`DELETE FROM customers WHERE name = $1`, [testCustomerName]);
    const custRes = await query(
      `INSERT INTO customers (name, urdu_name, phone, balance, status) VALUES ($1, $2, $3, 1000.00, 'active') RETURNING id`,
      [testCustomerName, testUrduName, testPhone]
    );
    createdCustomerId = custRes.rows[0].id;
  } catch (err) {
    console.warn('Note: Test customer insert (may already exist):', err.message);
  }

  try {
    // -------------------------------------------------------------
    // PART 1: BUG 1 - URDU TTS PRONUNCIATION & ROMAN URDU FALLBACK
    // -------------------------------------------------------------
    console.log(`${colors.yellow}--- Part 1: Bug 1 - Urdu Text-to-Speech Safeguards ---${colors.reset}`);

    await it('containsUrduScript correctly detects Urdu/Arabic Unicode characters', () => {
      assert.strictEqual(VoiceAgent.containsUrduScript('علی نے 500 روپے ادھار لیے'), true);
      assert.strictEqual(VoiceAgent.containsUrduScript('Ali ne 500 rupay udhaar liye'), false);
      assert.strictEqual(VoiceAgent.containsUrduScript('Customer علی ka balance 200 hai'), true);
      assert.strictEqual(VoiceAgent.containsUrduScript('12345!'), false);
    });

    await it('When Urdu voice is available, speaks Urdu text with Urdu voice', () => {
      const env = createMockTtsEnvironment([
        { name: 'Urdu Voice', lang: 'ur-PK' },
        { name: 'English Voice', lang: 'en-US' }
      ]);
      global.window = {
        speechSynthesis: env.mockSynth,
        SpeechSynthesisUtterance: env.MockSpeechSynthesisUtterance
      };
      global.localStorage = { getItem: () => 'false', setItem: () => {} };

      VoiceAgent.initTts();
      assert.strictEqual(VoiceAgent.isUrduVoiceAvailable, true);

      const spoken = VoiceAgent.speak('علی کا 500 روپے ادھار لکھ دیا گیا ہے');
      assert.strictEqual(spoken, true);
      assert.strictEqual(env.spokenUtterances.length, 1);
      assert.strictEqual(env.spokenUtterances[0].text, 'علی کا 500 روپے ادھار لکھ دیا گیا ہے');
      assert.strictEqual(env.spokenUtterances[0].voice.lang, 'ur-PK');
    });

    await it('When no Urdu voice is available, DOES NOT send Urdu script to English voice', () => {
      const env = createMockTtsEnvironment([
        { name: 'English Voice (US)', lang: 'en-US' }
      ]);
      global.window = {
        speechSynthesis: env.mockSynth,
        SpeechSynthesisUtterance: env.MockSpeechSynthesisUtterance
      };
      global.localStorage = { getItem: () => 'false', setItem: () => {} };

      VoiceAgent.initTts();
      assert.strictEqual(VoiceAgent.isUrduVoiceAvailable, false);

      // Call without romanUrdu option and with allowRomanize: false
      const spoken = VoiceAgent.speak('علی کا 500 روپے ادھار لکھ دیا گیا ہے', { allowRomanize: false });
      assert.strictEqual(spoken, false, 'Must reject speaking Urdu script with an English voice');
      assert.strictEqual(env.spokenUtterances.length, 0, 'No utterance should be passed to synth');
    });

    await it('Buildathon Fallback: When no Urdu voice is available, DOES NOT speak even if romanUrdu is provided', () => {
      const env = createMockTtsEnvironment([
        { name: 'English Voice (PK)', lang: 'en-PK' }
      ]);
      global.window = {
        speechSynthesis: env.mockSynth,
        SpeechSynthesisUtterance: env.MockSpeechSynthesisUtterance
      };
      global.localStorage = { getItem: () => 'false', setItem: () => {} };

      VoiceAgent.initTts();
      assert.strictEqual(VoiceAgent.isUrduVoiceAvailable, false);

      const spoken = VoiceAgent.speak('علی کا 500 روپے ادھار ہے', {
        romanUrdu: 'Ali ka 500 rupay udhaar hai'
      });

      assert.strictEqual(spoken, false, 'Must not speak when genuine Urdu voice is missing');
      assert.strictEqual(env.spokenUtterances.length, 0, 'No utterance should be passed to English fallback');
    });

    await it('Buildathon Fallback: UI detects absence of Urdu voice and flags isUrduVoiceAvailable = false', () => {
      const env = createMockTtsEnvironment([
        { name: 'English Voice (US)', lang: 'en-US' }
      ]);
      global.window = {
        speechSynthesis: env.mockSynth,
        SpeechSynthesisUtterance: env.MockSpeechSynthesisUtterance
      };
      global.localStorage = { getItem: () => 'false', setItem: () => {} };

      VoiceAgent.initTts();
      assert.strictEqual(VoiceAgent.isUrduVoiceAvailable, false);
      const voiceInfo = VoiceAgent.getVoiceInfo();
      assert.strictEqual(voiceInfo.isUrduAvailable, false);
    });

    await it('English voice must never receive Urdu-script text even if passed in options.romanUrdu', () => {
      const env = createMockTtsEnvironment([
        { name: 'English Voice (US)', lang: 'en-US' }
      ]);
      global.window = {
        speechSynthesis: env.mockSynth,
        SpeechSynthesisUtterance: env.MockSpeechSynthesisUtterance
      };
      global.localStorage = { getItem: () => 'false', setItem: () => {} };

      VoiceAgent.initTts();
      assert.strictEqual(VoiceAgent.isUrduVoiceAvailable, false);

      // Attempt to pass Urdu script as first arg and also in romanUrdu
      const spoken = VoiceAgent.speak('علی کا ادھار', {
        romanUrdu: 'طارق کا ادھار ۵۰۰',
        allowRomanize: false
      });

      assert.strictEqual(spoken, false, 'Must reject speaking Urdu script');
      assert.strictEqual(env.spokenUtterances.length, 0);
    });

    await it('Amount 500.00 is cleaned so it is not spoken as "point zero zero"', () => {
      const cleaned = VoiceAgent._cleanSpeechText('Ali ke naam 500.00 rupay aur Tariq ke 1,500.00 rupay');
      assert.strictEqual(cleaned, 'Ali ke naam 500 rupay aur Tariq ke 1,500 rupay');

      const env = createMockTtsEnvironment([
        { name: 'Google Urdu', lang: 'ur-PK' }
      ]);
      global.window = {
        speechSynthesis: env.mockSynth,
        SpeechSynthesisUtterance: env.MockSpeechSynthesisUtterance
      };
      global.localStorage = { getItem: () => 'false', setItem: () => {} };

      VoiceAgent.initTts();
      assert.strictEqual(VoiceAgent.isUrduVoiceAvailable, true);
      VoiceAgent.speak('Khatay mein darj ho gaya. Ali ke naam 500.00 rupay udhaar darj ho gaya hai.');

      assert.strictEqual(env.spokenUtterances.length, 1);
      assert.strictEqual(env.spokenUtterances[0].text, 'Khatay mein darj ho gaya. Ali ke naam 500 rupay udhaar darj ho gaya hai.');
    });

    await it('Backend parse-command supports on-demand romanize action', async () => {
      const res = await parseHandler({
        httpMethod: 'POST',
        body: JSON.stringify({
          action: 'romanize',
          text: 'علی نے پانچ سو روپے کا راشن ادھار لیا'
        })
      });

      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.success, true);
      assert.ok(data.roman_urdu, 'Should return roman_urdu');
      assert.strictEqual(VoiceAgent.containsUrduScript(data.roman_urdu), false, 'Romanized text must not contain Urdu script');
    });

    // -------------------------------------------------------------
    // PART 2: BUG 2 - VOICE COMMAND INTENT CLASSIFICATION & GUARD
    // -------------------------------------------------------------
    console.log(`\n${colors.yellow}--- Part 2: Bug 2 - Intent Disambiguation & Context-Aware Guard ---${colors.reset}`);

    const delay = ms => new Promise(res => setTimeout(res, ms));

    await it('Colloquial udhaar statement "Ali ka udhaar 500 hai" is classified as udhaar intent with amount 500', async () => {
      await delay(1200);
      const res = await parseHandler({
        httpMethod: 'POST',
        body: JSON.stringify({ message: 'Ali ka udhaar 500 hai' })
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.parsed.intent, 'udhaar');
      assert.strictEqual(data.parsed.amount_pkr, '500.00');
      assert.notStrictEqual(data.action_required, 'inquiry_result');
    });

    await it('Urdu script udhaar statement "علی کا ادھار 500 ہے" is classified as udhaar intent with amount 500', async () => {
      await delay(1200);
      const res = await parseHandler({
        httpMethod: 'POST',
        body: JSON.stringify({ message: 'علی کا ادھار 500 ہے' })
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.parsed.intent, 'udhaar');
      assert.strictEqual(data.parsed.amount_pkr, '500.00');
      assert.notStrictEqual(data.action_required, 'inquiry_result');
    });

    await it('Command for registered customer "Ali Tester ne 500 rupay ka udhaar liya" prepares confirmation draft', async () => {
      await delay(1200);
      const res = await parseHandler({
        httpMethod: 'POST',
        body: JSON.stringify({ message: 'Ali Tester ne 500 rupay ka udhaar liya' })
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.parsed.intent, 'udhaar');
      assert.strictEqual(data.parsed.amount_pkr, '500.00');
      assert.strictEqual(data.action_required, 'confirmation');
      assert.ok(data.draft, 'Should have prepared draft');
      assert.strictEqual(data.draft.amount, '500.00');
    });

    await it('Explicit recording verb "Ali Tester ka udhaar likho 500" prepares confirmation draft', async () => {
      await delay(1200);
      const res = await parseHandler({
        httpMethod: 'POST',
        body: JSON.stringify({ message: 'Ali Tester ka udhaar likho 500' })
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.parsed.intent, 'udhaar');
      assert.strictEqual(data.parsed.amount_pkr, '500.00');
      assert.strictEqual(data.action_required, 'confirmation');
    });

    await it('Transaction command missing amount "Ali ka udhaar likho" returns missing_amount, NEVER inquiry', async () => {
      await delay(1200);
      const res = await parseHandler({
        httpMethod: 'POST',
        body: JSON.stringify({ message: 'Ali ka udhaar likho' })
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.parsed.intent, 'udhaar');
      assert.strictEqual(data.parsed.amount_pkr, null);
      assert.strictEqual(data.action_required, 'missing_amount');
    });

    await it('Balance inquiry "Ali Tester ka balance kitna hai?" correctly remains inquiry and returns inquiry_result', async () => {
      await delay(1200);
      const res = await parseHandler({
        httpMethod: 'POST',
        body: JSON.stringify({ message: 'Ali Tester ka balance kitna hai?' })
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.parsed.intent, 'inquiry');
      assert.strictEqual(data.action_required, 'inquiry_result');
      assert.ok(data.inquiry, 'Should provide inquiry details');
      assert.strictEqual(data.inquiry.customer_name, 'Ali Tester');
    });

    await it('Balance inquiry with udhaar keyword "Tariq ka kitna udhaar baaqi hai?" correctly remains inquiry', async () => {
      await delay(1200);
      const res = await parseHandler({
        httpMethod: 'POST',
        body: JSON.stringify({ message: 'Tariq ka kitna udhaar baaqi hai?' })
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.parsed.intent, 'inquiry');
      assert.notStrictEqual(data.parsed.intent, 'udhaar');
    });

    await it('Payment command "Ali Tester ne 200 rupay wapas kiye" is classified as payment with confirmation draft', async () => {
      await delay(1200);
      const res = await parseHandler({
        httpMethod: 'POST',
        body: JSON.stringify({ message: 'Ali Tester ne 200 rupay wapas kiye' })
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.parsed.intent, 'payment');
      assert.strictEqual(data.parsed.amount_pkr, '200.00');
      assert.strictEqual(data.action_required, 'confirmation');
      assert.ok(data.draft, 'Should have prepared payment draft');
    });

    // -------------------------------------------------------------
    // PART 3: EXACT MANDATORY TEST CASES
    // -------------------------------------------------------------
    console.log(`\n${colors.yellow}--- Part 3: Mandatory Test Verification Cases ---${colors.reset}`);

    // Case 1: "Ali ka udhaar 500 hai" -> udhaar, amount 500
    await it('Case 1: "Ali ka udhaar 500 hai" -> udhaar, amount 500', async () => {
      await delay(1200);
      const res = await parseHandler({
        httpMethod: 'POST',
        body: JSON.stringify({ message: 'Ali ka udhaar 500 hai' })
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.parsed.intent, 'udhaar');
      assert.strictEqual(data.parsed.amount_pkr, '500.00');
    });

    // Case 2: "Ali ka udhaar likho" -> udhaar, amount null
    await it('Case 2: "Ali ka udhaar likho" -> udhaar, amount null', async () => {
      await delay(1200);
      const res = await parseHandler({
        httpMethod: 'POST',
        body: JSON.stringify({ message: 'Ali ka udhaar likho' })
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.parsed.intent, 'udhaar');
      assert.strictEqual(data.parsed.amount_pkr, null);
    });

    // Case 3: "Ali ka udhaar kitna hai?" -> inquiry
    await it('Case 3: "Ali ka udhaar kitna hai?" -> inquiry', async () => {
      await delay(1200);
      const res = await parseHandler({
        httpMethod: 'POST',
        body: JSON.stringify({ message: 'Ali ka udhaar kitna hai?' })
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.parsed.intent, 'inquiry');
    });

    // Case 4: "Ali ka hisaab batao" -> inquiry
    await it('Case 4: "Ali ka hisaab batao" -> inquiry', async () => {
      await delay(1200);
      const res = await parseHandler({
        httpMethod: 'POST',
        body: JSON.stringify({ message: 'Ali ka hisaab batao' })
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.parsed.intent, 'inquiry');
    });

    // Case 5: "Ali ko 500 ka udhaar diya" -> udhaar, amount 500
    await it('Case 5: "Ali ko 500 ka udhaar diya" -> udhaar, amount 500', async () => {
      await delay(1200);
      const res = await parseHandler({
        httpMethod: 'POST',
        body: JSON.stringify({ message: 'Ali ko 500 ka udhaar diya' })
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.parsed.intent, 'udhaar');
      assert.strictEqual(data.parsed.amount_pkr, '500.00');
    });

    // Case 6: "500 ka udhaar likho Ali ka" -> udhaar, amount 500
    await it('Case 6: "500 ka udhaar likho Ali ka" -> udhaar, amount 500', async () => {
      await delay(1200);
      const res = await parseHandler({
        httpMethod: 'POST',
        body: JSON.stringify({ message: '500 ka udhaar likho Ali ka' })
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.parsed.intent, 'udhaar');
      assert.strictEqual(data.parsed.amount_pkr, '500.00');
    });

    // Case 7: "علی کا ادھار ۵۰۰ ہے" -> udhaar, amount 500
    await it('Case 7: "علی کا ادھار ۵۰۰ ہے" -> udhaar, amount 500', async () => {
      await delay(1200);
      const res = await parseHandler({
        httpMethod: 'POST',
        body: JSON.stringify({ message: 'علی کا ادھار ۵۰۰ ہے' })
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.parsed.intent, 'udhaar');
      assert.strictEqual(data.parsed.amount_pkr, '500.00');
    });

    // Case 8: "علی کا ادھار کتنا ہے؟" -> inquiry
    await it('Case 8: "علی کا ادھار کتنا ہے؟" -> inquiry', async () => {
      await delay(1200);
      const res = await parseHandler({
        httpMethod: 'POST',
        body: JSON.stringify({ message: 'علی کا ادھار کتنا ہے؟' })
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.parsed.intent, 'inquiry');
    });

    // Case 9: "Ali ne ٢٠٠ rupay wapas kiye" -> payment, amount 200
    await it('Case 9: "Ali ne ٢٠٠ rupay wapas kiye" -> payment, amount 200', async () => {
      await delay(1200);
      const res = await parseHandler({
        httpMethod: 'POST',
        body: JSON.stringify({ message: 'Ali ne ٢٠٠ rupay wapas kiye' })
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.parsed.intent, 'payment');
      assert.strictEqual(data.parsed.amount_pkr, '200.00');
    });

    // -------------------------------------------------------------
    // PART 4: ADDITIONAL KITNA / TRANSACTION DISAMBIGUATION CHECKS
    // -------------------------------------------------------------
    console.log(`\n${colors.yellow}--- Part 4: Additional Kitna vs Transaction Edge Cases ---${colors.reset}`);

    // Edge Case 1: "Ali ne kitna udhaar liya?" -> inquiry
    await it('Edge Case 1: "Ali ne kitna udhaar liya?" -> inquiry', async () => {
      await delay(1200);
      const res = await parseHandler({
        httpMethod: 'POST',
        body: JSON.stringify({ message: 'Ali ne kitna udhaar liya?' })
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.parsed.intent, 'inquiry');
      assert.notStrictEqual(data.parsed.intent, 'udhaar');
    });

    // Edge Case 2: "Ali ne 500 rupay ka udhaar liya" -> udhaar, amount 500
    await it('Edge Case 2: "Ali ne 500 rupay ka udhaar liya" -> udhaar, amount 500', async () => {
      await delay(1200);
      const res = await parseHandler({
        httpMethod: 'POST',
        body: JSON.stringify({ message: 'Ali ne 500 rupay ka udhaar liya' })
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.parsed.intent, 'udhaar');
      assert.strictEqual(data.parsed.amount_pkr, '500.00');
    });

    // Edge Case 3: "Ali ko kitna payment diya tha?" -> inquiry
    await it('Edge Case 3: "Ali ko kitna payment diya tha?" -> inquiry', async () => {
      await delay(1200);
      const res = await parseHandler({
        httpMethod: 'POST',
        body: JSON.stringify({ message: 'Ali ko kitna payment diya tha?' })
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.parsed.intent, 'inquiry');
      assert.notStrictEqual(data.parsed.intent, 'payment');
    });

    // Edge Case 4: "Ali ne 200 rupay wapas kiye" -> payment, amount 200
    await it('Edge Case 4: "Ali ne 200 rupay wapas kiye" -> payment, amount 200', async () => {
      await delay(1200);
      const res = await parseHandler({
        httpMethod: 'POST',
        body: JSON.stringify({ message: 'Ali ne 200 rupay wapas kiye' })
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.parsed.intent, 'payment');
      assert.strictEqual(data.parsed.amount_pkr, '200.00');
    });

    // Edge Case 5: "Ali ka udhaar 500 hai, likho" -> udhaar, amount 500
    await it('Edge Case 5: "Ali ka udhaar 500 hai, likho" -> udhaar, amount 500', async () => {
      await delay(1200);
      const res = await parseHandler({
        httpMethod: 'POST',
        body: JSON.stringify({ message: 'Ali ka udhaar 500 hai, likho' })
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.parsed.intent, 'udhaar');
      assert.strictEqual(data.parsed.amount_pkr, '500.00');
    });

  } finally {
    if (createdCustomerId) {
      try {
        await query(`DELETE FROM customers WHERE id = $1`, [createdCustomerId]);
      } catch (_) {}
    }
  }

  console.log(`\n${colors.bold}Summary:${colors.reset} ${colors.green}${passed} passed${colors.reset}, ${failed ? colors.red + failed + ' failed' : '0 failed'}\n`);
  if (failed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTests().catch(err => {
  console.error('Fatal error in regression test suite:', err);
  process.exit(1);
});
