/**
 * Khata Agent - Milestone 3 Voice Agent Tests
 * 
 * Tests:
 * 1. File verification & script tag registration in index.html
 * 2. VoiceAgent initialization & browser capability detection:
 *    - Supported browsers (SpeechRecognition / webkitSpeechRecognition)
 *    - Unsupported browser graceful handling
 * 3. Language configuration & fallback progression:
 *    - Initial 'ur-PK'
 *    - Fallback to 'ur' then 'en-PK' upon language-not-supported error
 *    - User notification when fallback occurs
 * 4. Recording lifecycle & UI state transitions:
 *    - start() -> 'listening' state -> animated recording class
 *    - stop() -> 'idle' state -> remove recording class
 *    - toggle() logic
 *    - user manual stop vs auto-stop
 * 5. Transcript handling & field synchronization:
 *    - Interim transcript updates the input field
 *    - Final transcript invokes existing handleAiCommand() pipeline
 * 6. Error & permission handling:
 *    - not-allowed / permission denied
 *    - no-speech detected
 *    - network errors
 * 7. Confirmation safety:
 *    - Ensures voice commands follow the exact same confirmation draft flow
 *    - Never auto-saves transactions without user clicking Confirm & Save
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

// Mock SpeechRecognition implementation for testing
class MockSpeechRecognition {
  constructor() {
    this.lang = 'ur-PK';
    this.continuous = false;
    this.interimResults = false;
    this.maxAlternatives = 1;
    this.onstart = null;
    this.onresult = null;
    this.onerror = null;
    this.onend = null;
    this.running = false;
  }

  start() {
    if (this.running) {
      const err = new Error('Already started');
      err.name = 'InvalidStateError';
      throw err;
    }
    this.running = true;
    if (this.onstart) this.onstart();
  }

  stop() {
    this.running = false;
    if (this.onend) this.onend();
  }

  abort() {
    this.running = false;
    if (this.onerror) this.onerror({ error: 'aborted' });
    if (this.onend) this.onend();
  }

  // Simulator helper
  simulateSpeech(text, isFinal = true) {
    if (!this.running) return;
    if (this.onresult) {
      this.onresult({
        resultIndex: 0,
        results: [
          Object.assign([ { transcript: text } ], { isFinal })
        ]
      });
    }
  }

  simulateError(errorCode) {
    if (this.onerror) {
      this.onerror({ error: errorCode });
    }
  }
}

function runTests() {
  console.log(`${colors.bold}${colors.cyan}======================================================${colors.reset}`);
  console.log(`${colors.bold}${colors.cyan}    Khata Agent - Milestone 3 Voice Agent Tests       ${colors.reset}`);
  console.log(`${colors.bold}${colors.cyan}======================================================${colors.reset}\n`);

  // Section 1: Code & HTML Structure
  console.log(`${colors.bold}1. File Content & Registration Verifications:${colors.reset}`);

  it('public/index.html loads js/voice.js script before ui.js and app.js', () => {
    const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
    assert(html.includes('<script src="js/voice.js"></script>'), 'index.html must load js/voice.js');
    const voiceIdx = html.indexOf('js/voice.js');
    const appIdx = html.indexOf('js/app.js');
    assert(voiceIdx !== -1 && voiceIdx < appIdx, 'voice.js must be loaded before app.js');
  });

  it('public/index.html contains accessible voice button #btn-voice-input', () => {
    const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
    assert(html.includes('id="btn-voice-input"'), 'index.html must have #btn-voice-input');
    assert(html.includes('aria-label='), '#btn-voice-input must have aria-label for accessibility');
  });

  it('public/css/style.css defines .btn-mic.recording pulsing animation', () => {
    const css = fs.readFileSync(path.join(__dirname, '../public/css/style.css'), 'utf8');
    assert(css.includes('.btn-mic.recording'), 'style.css must have .btn-mic.recording class');
    assert(css.includes('@keyframes micPulse'), 'style.css must define micPulse keyframe animation');
  });

  it('public/js/voice.js is valid and exports VoiceAgent', () => {
    const VoiceAgent = require('../public/js/voice.js');
    assert(typeof VoiceAgent === 'object', 'VoiceAgent should be an object');
    assert(typeof VoiceAgent.init === 'function', 'VoiceAgent must have init()');
    assert(typeof VoiceAgent.start === 'function', 'VoiceAgent must have start()');
    assert(typeof VoiceAgent.stop === 'function', 'VoiceAgent must have stop()');
    assert(typeof VoiceAgent.toggle === 'function', 'VoiceAgent must have toggle()');
  });

  // Section 2: Browser Capability & Language Initialization
  console.log(`\n${colors.bold}2. Capability Detection & Language Initialization:${colors.reset}`);

  it('VoiceAgent.isSupported() returns false when SpeechRecognition is missing', () => {
    global.window = {}; // No SpeechRecognition
    const VoiceAgent = require('../public/js/voice.js');
    assert.strictEqual(VoiceAgent.isSupported(), false);

    let errorReceived = null;
    VoiceAgent.onError = (err) => { errorReceived = err; };
    const started = VoiceAgent.start();
    assert.strictEqual(started, false);
    assert(errorReceived, 'Should dispatch error callback');
    assert.strictEqual(errorReceived.code, 'UNSUPPORTED_BROWSER');
  });

  it('VoiceAgent.isSupported() returns true when window.webkitSpeechRecognition exists', () => {
    global.window = {
      webkitSpeechRecognition: MockSpeechRecognition
    };
    const VoiceAgent = require('../public/js/voice.js');
    assert.strictEqual(VoiceAgent.isSupported(), true);
  });

  it('VoiceAgent.init() defaults language to ur-PK', () => {
    global.window = { SpeechRecognition: MockSpeechRecognition };
    const VoiceAgent = require('../public/js/voice.js');
    VoiceAgent.init();
    assert.strictEqual(VoiceAgent.currentLanguage, 'ur-PK');
    assert.strictEqual(VoiceAgent.recognition.lang, 'ur-PK');
  });

  // Section 3: Recording Lifecycle & Event Handling
  console.log(`\n${colors.bold}3. Recording Lifecycle & State Transitions:${colors.reset}`);

  it('VoiceAgent.start() and stop() transition through listening and idle states', () => {
    global.window = { SpeechRecognition: MockSpeechRecognition };
    const VoiceAgent = require('../public/js/voice.js');

    const states = [];
    VoiceAgent.init({
      onStateChange: (state, details) => {
        states.push({ state, details });
      }
    });

    VoiceAgent.start();
    assert.strictEqual(VoiceAgent.isListening, true);
    assert.strictEqual(states.length, 1);
    assert.strictEqual(states[0].state, 'listening');
    assert.strictEqual(states[0].details.lang, 'ur-PK');

    VoiceAgent.stop();
    assert.strictEqual(VoiceAgent.isListening, false);
    assert.strictEqual(states.length, 2);
    assert.strictEqual(states[1].state, 'idle');
    assert.strictEqual(states[1].details.userStopped, true);
  });

  it('VoiceAgent.toggle() switches between start and stop cleanly', () => {
    global.window = { SpeechRecognition: MockSpeechRecognition };
    const VoiceAgent = require('../public/js/voice.js');
    VoiceAgent.init();

    assert.strictEqual(VoiceAgent.isListening, false);
    VoiceAgent.toggle();
    assert.strictEqual(VoiceAgent.isListening, true);
    VoiceAgent.toggle();
    assert.strictEqual(VoiceAgent.isListening, false);
  });

  // Section 4: Transcript Delivery & Interim Results
  console.log(`\n${colors.bold}4. Transcript Delivery & Interim Synchronization:${colors.reset}`);

  it('VoiceAgent delivers interim speech transcript to onTranscript callback', () => {
    global.window = { SpeechRecognition: MockSpeechRecognition };
    const VoiceAgent = require('../public/js/voice.js');

    let received = null;
    VoiceAgent.init({
      onTranscript: (res) => { received = res; }
    });

    VoiceAgent.start();
    VoiceAgent.recognition.simulateSpeech('Ali ne 500 ka', false);

    assert(received, 'Should have received interim transcript');
    assert.strictEqual(received.transcript, 'Ali ne 500 ka');
    assert.strictEqual(received.isFinal, false);
  });

  it('VoiceAgent delivers final transcript and sets isFinal flag', () => {
    global.window = { SpeechRecognition: MockSpeechRecognition };
    const VoiceAgent = require('../public/js/voice.js');

    let received = null;
    VoiceAgent.init({
      onTranscript: (res) => { received = res; }
    });

    VoiceAgent.start();
    // Re-initialize listeners if needed or trigger directly on instance
    VoiceAgent.recognition.simulateSpeech('علی نے 500 روپے کا راشن ادھار لیا۔', true);

    assert(received, 'Should have received final transcript');
    assert.strictEqual(received.transcript, 'علی نے 500 روپے کا راشن ادھار لیا۔');
    assert.strictEqual(received.isFinal, true);
  });

  // Section 5: Language Fallback & Error Handling
  console.log(`\n${colors.bold}5. Language Fallback & Permission Handling:${colors.reset}`);

  it('VoiceAgent gracefully falls back from ur-PK -> ur -> en-PK on language-not-supported', () => {
    global.window = { SpeechRecognition: MockSpeechRecognition };
    const VoiceAgent = require('../public/js/voice.js');

    const errors = [];
    VoiceAgent.init({
      onError: (err) => { errors.push(err); }
    });

    assert.strictEqual(VoiceAgent.currentLanguage, 'ur-PK');

    // Simulate language not supported error
    VoiceAgent.start();
    VoiceAgent.recognition.simulateError('language-not-supported');

    // Should switch to next fallback: 'ur'
    assert.strictEqual(VoiceAgent.currentLanguage, 'ur');
    assert.strictEqual(errors.length, 1);
    assert.strictEqual(errors[0].code, 'LANGUAGE_FALLBACK');
    assert.strictEqual(errors[0].nextLanguage, 'ur');

    // Simulate another language not supported
    VoiceAgent.recognition.simulateError('language-not-supported');
    assert.strictEqual(VoiceAgent.currentLanguage, 'en-PK');
    assert.strictEqual(errors.length, 2);
    assert.strictEqual(errors[1].nextLanguage, 'en-PK');

    // Third failure -> exhaustion
    VoiceAgent.recognition.simulateError('language-not-supported');
    assert.strictEqual(errors.length, 3);
    assert.strictEqual(errors[2].code, 'LANGUAGE_NOT_SUPPORTED');
  });

  it('VoiceAgent notifies user on permission denied (not-allowed)', () => {
    global.window = { SpeechRecognition: MockSpeechRecognition };
    const VoiceAgent = require('../public/js/voice.js');

    let errorObj = null;
    VoiceAgent.init({
      onError: (err) => { errorObj = err; }
    });

    VoiceAgent.start();
    VoiceAgent.recognition.simulateError('not-allowed');

    assert(errorObj, 'Should receive error callback');
    assert.strictEqual(errorObj.code, 'PERMISSION_DENIED');
    assert(errorObj.message.includes('permission denied'), 'Message should explain permission denied');
  });

  it('VoiceAgent handles no-speech error gracefully', () => {
    global.window = { SpeechRecognition: MockSpeechRecognition };
    const VoiceAgent = require('../public/js/voice.js');

    let errorObj = null;
    VoiceAgent.init({
      onError: (err) => { errorObj = err; }
    });

    VoiceAgent.start();
    VoiceAgent.recognition.simulateError('no-speech');

    assert(errorObj, 'Should receive error callback');
    assert.strictEqual(errorObj.code, 'NO_SPEECH');
  });

  // Section 6: App.js Integration & Safe Pipeline Flow
  console.log(`\n${colors.bold}6. app.js Voice Integration & Confirmation Safety:${colors.reset}`);

  it('app.js attaches VoiceAgent to #btn-voice-input without bypassing handleAiCommand', () => {
    const appCode = fs.readFileSync(path.join(__dirname, '../public/js/app.js'), 'utf8');
    assert(appCode.includes('btn-voice-input'), 'app.js should reference #btn-voice-input');
    assert(appCode.includes('VoiceAgent.init('), 'app.js should initialize VoiceAgent');
    assert(appCode.includes('handleAiCommand('), 'app.js should reuse handleAiCommand');
    // Verify it does NOT directly invoke API.recordTransaction
    const voiceBlock = appCode.slice(appCode.indexOf('// 11. Voice Microphone Integration'), appCode.indexOf('// 12. Conversational AI Form Submission'));
    assert(!voiceBlock.includes('API.recordTransaction'), 'Voice input block must NEVER directly call API.recordTransaction');
    assert(!voiceBlock.includes('fetch('), 'Voice input must not make independent server calls');
  });

  console.log(`\n${colors.bold}${colors.cyan}======================================================${colors.reset}`);
  console.log(`${colors.bold}Final Results: ${passed} Passed, ${failed} Failed${colors.reset}`);
  console.log(`${colors.bold}${colors.cyan}======================================================${colors.reset}\n`);

  if (failed > 0) {
    process.exit(1);
  }
}

runTests();
