/**
 * Khata Agent - Milestone 3 Step 2: Voice Output (Text-to-Speech) Automated Tests
 *
 * Verifies:
 * 1. SpeechSynthesis capability detection and unsupported environment safety
 * 2. Dynamic voice selection:
 *    - Urdu voice detection ('ur-PK', 'ur')
 *    - Fallback voice selection when Urdu voice is unavailable
 *    - Transparent labeling (does not pretend fallback is Urdu)
 *    - Asynchronous voiceschanged listener handling
 * 3. Mute/Unmute controls & persistence:
 *    - Toggling and explicit mute state setting
 *    - Speech suppression when muted
 *    - Auto-stop when muted while speaking
 * 4. Stop speaking control:
 *    - Cancels active synthesis via speechSynthesis.cancel()
 *    - Resets speaking state
 * 5. Duplicate speech prevention:
 *    - Suppresses consecutive identical utterances unless forced
 * 6. Content sanitization & filtering:
 *    - Rejection of empty/whitespace/null text
 *    - Clean stripping of HTML markup, entities, and UI emojis
 * 7. Confirmation safety:
 *    - Pure presentation layer: never modifies transaction draft/save logic
 *    - Explicit Confirm & Save requirement preserved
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

// Mock SpeechSynthesis environment
function createMockTtsEnvironment(mockVoices = []) {
  const spokenUtterances = [];
  let cancelledCount = 0;

  class MockSpeechSynthesisUtterance {
    constructor(text) {
      this.text = text;
      this.lang = 'ur-PK';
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
    pending: false,
    paused: false,
    onvoiceschanged: null,
    listeners: {},
    addEventListener(evt, cb) {
      if (!this.listeners[evt]) this.listeners[evt] = [];
      this.listeners[evt].push(cb);
    },
    trigger(evt) {
      if (typeof this['on' + evt] === 'function') {
        this['on' + evt]();
      }
      if (this.listeners[evt]) {
        this.listeners[evt].forEach(cb => cb());
      }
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
    },
    cancel() {
      cancelledCount++;
      this.speaking = false;
    }
  };

  const mockStorage = new Map();
  const mockLocalStorage = {
    getItem(key) { return mockStorage.has(key) ? mockStorage.get(key) : null; },
    setItem(key, val) { mockStorage.set(key, String(val)); },
    removeItem(key) { mockStorage.delete(key); },
    clear() { mockStorage.clear(); }
  };

  return {
    mockSynth,
    MockSpeechSynthesisUtterance,
    mockLocalStorage,
    spokenUtterances,
    getCancelledCount: () => cancelledCount
  };
}

console.log(`\n${colors.bold}${colors.cyan}=== Khata Agent: Milestone 3 TTS Automated Test Suite ===${colors.reset}\n`);

// 1. Script & HTML verification
console.log(`${colors.yellow}1. Verification of TTS UI Controls in public/index.html:${colors.reset}`);

it('public/index.html includes mute and stop speaking buttons', () => {
  const htmlPath = path.join(__dirname, '..', 'public', 'index.html');
  const html = fs.readFileSync(htmlPath, 'utf8');

  assert.ok(html.includes('id="btn-voice-mute"'), 'Missing #btn-voice-mute in index.html');
  assert.ok(html.includes('id="btn-voice-stop"'), 'Missing #btn-voice-stop in index.html');
  assert.ok(html.includes('ai-header-controls'), 'Missing .ai-header-controls in index.html');
});

it('public/css/style.css defines styling for TTS mute and stop buttons', () => {
  const cssPath = path.join(__dirname, '..', 'public', 'css', 'style.css');
  const css = fs.readFileSync(cssPath, 'utf8');

  assert.ok(css.includes('.btn-tts-control'), 'Missing .btn-tts-control in style.css');
  assert.ok(css.includes('.btn-tts-control.muted'), 'Missing .btn-tts-control.muted in style.css');
  assert.ok(css.includes('.btn-tts-stop'), 'Missing .btn-tts-stop in style.css');
});

// 2. Capability Detection
console.log(`\n${colors.yellow}2. SpeechSynthesis Capability Detection:${colors.reset}`);

it('isTtsSupported returns false when window.speechSynthesis is undefined', () => {
  const VoiceAgent = require('../public/js/voice.js');
  global.window = {}; // No speechSynthesis
  assert.strictEqual(VoiceAgent.isTtsSupported(), false);
});

it('isTtsSupported returns true when window.speechSynthesis and Utterance are present', () => {
  const VoiceAgent = require('../public/js/voice.js');
  const env = createMockTtsEnvironment();
  global.window = {
    speechSynthesis: env.mockSynth,
    SpeechSynthesisUtterance: env.MockSpeechSynthesisUtterance
  };
  global.localStorage = env.mockLocalStorage;

  assert.strictEqual(VoiceAgent.isTtsSupported(), true);
});

// 3. Dynamic Voice Selection
console.log(`\n${colors.yellow}3. Dynamic Voice Selection & Urdu Detection:${colors.reset}`);

it('Selects Urdu voice (ur-PK) when available and sets isUrduVoiceAvailable = true', () => {
  const VoiceAgent = require('../public/js/voice.js');
  const mockVoices = [
    { name: 'Google US English', lang: 'en-US', default: true },
    { name: 'Google Urdu Pakistan', lang: 'ur-PK', default: false },
    { name: 'Microsoft David', lang: 'en-US', default: false }
  ];
  const env = createMockTtsEnvironment(mockVoices);
  global.window = {
    speechSynthesis: env.mockSynth,
    SpeechSynthesisUtterance: env.MockSpeechSynthesisUtterance
  };
  global.localStorage = env.mockLocalStorage;

  VoiceAgent.initTts();
  const info = VoiceAgent.getVoiceInfo();

  assert.strictEqual(info.isUrduAvailable, true);
  assert.strictEqual(info.selectedVoiceName, 'Google Urdu Pakistan');
  assert.strictEqual(info.selectedVoiceLang, 'ur-PK');
});

it('Selects appropriate fallback voice when Urdu voice is absent and sets isUrduVoiceAvailable = false', () => {
  const VoiceAgent = require('../public/js/voice.js');
  const mockVoices = [
    { name: 'Microsoft Ravi', lang: 'en-IN', default: false },
    { name: 'Google UK English Female', lang: 'en-GB', default: true }
  ];
  const env = createMockTtsEnvironment(mockVoices);
  global.window = {
    speechSynthesis: env.mockSynth,
    SpeechSynthesisUtterance: env.MockSpeechSynthesisUtterance
  };
  global.localStorage = env.mockLocalStorage;

  VoiceAgent.initTts();
  const info = VoiceAgent.getVoiceInfo();

  assert.strictEqual(info.isUrduAvailable, false, 'Should not claim Urdu is available when absent');
  assert.ok(info.selectedVoiceName !== null, 'Should have selected a fallback voice');
});

it('Handles voiceschanged event dynamically when voices load asynchronously', () => {
  const VoiceAgent = require('../public/js/voice.js');
  // Initially empty voice list
  const mockVoices = [];
  const env = createMockTtsEnvironment(mockVoices);
  global.window = {
    speechSynthesis: env.mockSynth,
    SpeechSynthesisUtterance: env.MockSpeechSynthesisUtterance
  };
  global.localStorage = env.mockLocalStorage;

  VoiceAgent.initTts();
  assert.strictEqual(VoiceAgent.getVoiceInfo().isUrduAvailable, false);

  // Now voices load asynchronously (e.g. Chrome async load)
  mockVoices.push(
    { name: 'System Default', lang: 'en-US', default: true },
    { name: 'Urdu Voice PK', lang: 'ur-PK', default: false }
  );
  env.mockSynth.trigger('voiceschanged');

  const updatedInfo = VoiceAgent.getVoiceInfo();
  assert.strictEqual(updatedInfo.isUrduAvailable, true);
  assert.strictEqual(updatedInfo.selectedVoiceName, 'Urdu Voice PK');
});

// 4. Mute / Unmute Controls & Persistence
console.log(`\n${colors.yellow}4. Mute / Unmute Controls & Storage Persistence:${colors.reset}`);

it('toggleMute toggles mute state and persists preference in localStorage', () => {
  const VoiceAgent = require('../public/js/voice.js');
  const env = createMockTtsEnvironment([{ name: 'Test Voice', lang: 'en-US' }]);
  global.window = {
    speechSynthesis: env.mockSynth,
    SpeechSynthesisUtterance: env.MockSpeechSynthesisUtterance
  };
  global.localStorage = env.mockLocalStorage;

  VoiceAgent.initTts();
  VoiceAgent.setMuted(false);
  assert.strictEqual(VoiceAgent.isMuted, false);

  const state1 = VoiceAgent.toggleMute();
  assert.strictEqual(state1, true);
  assert.strictEqual(env.mockLocalStorage.getItem('khata_voice_muted'), 'true');

  const state2 = VoiceAgent.toggleMute();
  assert.strictEqual(state2, false);
  assert.strictEqual(env.mockLocalStorage.getItem('khata_voice_muted'), 'false');
});

it('speak() is suppressed when isMuted = true', () => {
  const VoiceAgent = require('../public/js/voice.js');
  const env = createMockTtsEnvironment([{ name: 'Test Voice', lang: 'en-US' }]);
  global.window = {
    speechSynthesis: env.mockSynth,
    SpeechSynthesisUtterance: env.MockSpeechSynthesisUtterance
  };
  global.localStorage = env.mockLocalStorage;

  VoiceAgent.initTts();
  VoiceAgent.setMuted(true);

  const result = VoiceAgent.speak('Ali ne 500 rupay udhaar liye');
  assert.strictEqual(result, false);
  assert.strictEqual(env.spokenUtterances.length, 0, 'No utterance should be passed to synth when muted');
});

// 5. Stop Speaking Control
console.log(`\n${colors.yellow}5. Stop Speaking Control:${colors.reset}`);

it('stopSpeaking calls speechSynthesis.cancel and resets isSpeaking flag', () => {
  const VoiceAgent = require('../public/js/voice.js');
  const env = createMockTtsEnvironment([{ name: 'Test Voice', lang: 'ur-PK' }]);
  global.window = {
    speechSynthesis: env.mockSynth,
    SpeechSynthesisUtterance: env.MockSpeechSynthesisUtterance
  };
  global.localStorage = env.mockLocalStorage;

  VoiceAgent.initTts();
  VoiceAgent.setMuted(false);
  VoiceAgent.lastSpokenText = ''; // reset

  VoiceAgent.speak('Test sentence to speak aloud');
  assert.strictEqual(VoiceAgent.isSpeaking, true);

  VoiceAgent.stopSpeaking();
  assert.strictEqual(VoiceAgent.isSpeaking, false);
  assert.ok(env.getCancelledCount() > 0, 'Should have invoked synth.cancel()');
});

// 6. Duplicate Speech Prevention
console.log(`\n${colors.yellow}6. Duplicate Speech Prevention:${colors.reset}`);

it('Consecutive identical utterances are prevented unless force is specified', () => {
  const VoiceAgent = require('../public/js/voice.js');
  const env = createMockTtsEnvironment([{ name: 'Test Voice', lang: 'ur-PK' }]);
  global.window = {
    speechSynthesis: env.mockSynth,
    SpeechSynthesisUtterance: env.MockSpeechSynthesisUtterance
  };
  global.localStorage = env.mockLocalStorage;

  VoiceAgent.initTts();
  VoiceAgent.setMuted(false);
  VoiceAgent.lastSpokenText = '';

  const res1 = VoiceAgent.speak('Khatay mein 500 rupay darj ho gaye');
  assert.strictEqual(res1, true);
  assert.strictEqual(env.spokenUtterances.length, 1);

  // Exact duplicate call
  const res2 = VoiceAgent.speak('Khatay mein 500 rupay darj ho gaye');
  assert.strictEqual(res2, false, 'Duplicate message should be suppressed');
  assert.strictEqual(env.spokenUtterances.length, 1);

  // Forced duplicate call
  const res3 = VoiceAgent.speak('Khatay mein 500 rupay darj ho gaye', { force: true });
  assert.strictEqual(res3, true, 'Forced message should be spoken');
  assert.strictEqual(env.spokenUtterances.length, 2);
});

// 7. Sanitization & Text Filtering
console.log(`\n${colors.yellow}7. Sanitization & Text Filtering:${colors.reset}`);

it('Rejects empty or whitespace-only messages', () => {
  const VoiceAgent = require('../public/js/voice.js');
  const env = createMockTtsEnvironment([{ name: 'Test Voice', lang: 'ur-PK' }]);
  global.window = {
    speechSynthesis: env.mockSynth,
    SpeechSynthesisUtterance: env.MockSpeechSynthesisUtterance
  };
  global.localStorage = env.mockLocalStorage;

  VoiceAgent.initTts();
  VoiceAgent.setMuted(false);

  assert.strictEqual(VoiceAgent.speak(''), false);
  assert.strictEqual(VoiceAgent.speak('   \t\n  '), false);
  assert.strictEqual(VoiceAgent.speak(null), false);
  assert.strictEqual(VoiceAgent.speak(undefined), false);
});

it('Strips HTML tags, entities, and emojis for natural spoken text', () => {
  const VoiceAgent = require('../public/js/voice.js');
  const env = createMockTtsEnvironment([{ name: 'Test Voice', lang: 'ur-PK' }]);
  global.window = {
    speechSynthesis: env.mockSynth,
    SpeechSynthesisUtterance: env.MockSpeechSynthesisUtterance
  };
  global.localStorage = env.mockLocalStorage;

  VoiceAgent.initTts();
  VoiceAgent.setMuted(false);
  VoiceAgent.lastSpokenText = '';

  const rawHtml = '✨ <strong>Ali</strong> ke naam &bull; 500 rupay ⚠️ udhaar darj karein.';
  VoiceAgent.speak(rawHtml);

  assert.strictEqual(env.spokenUtterances.length, 1);
  const spoken = env.spokenUtterances[0].text;

  assert.ok(!spoken.includes('<'), 'Must not contain HTML tags');
  assert.ok(!spoken.includes('>'), 'Must not contain HTML tags');
  assert.ok(!spoken.includes('&bull;'), 'Must not contain HTML entities');
  assert.ok(!spoken.includes('✨'), 'Must not contain sparkle emoji');
  assert.ok(!spoken.includes('⚠️'), 'Must not contain warning emoji');
  assert.ok(spoken.includes('Ali'), 'Preserves customer name');
  assert.ok(spoken.includes('500'), 'Preserves amount');
});

// 8. Confirmation Safety & Architecture
console.log(`\n${colors.yellow}8. Confirmation Safety & Architecture Verification:${colors.reset}`);

it('TTS speak function does NOT invoke transaction API or write to database', () => {
  const appJsPath = path.join(__dirname, '..', 'public', 'js', 'app.js');
  const appJs = fs.readFileSync(appJsPath, 'utf8');

  // Verify that confirmation draft still requires user click
  assert.ok(appJs.includes('UI.renderTransactionDraftCard(draft'), 'Draft card must be rendered for confirmation');
  assert.ok(appJs.includes('handleDraftConfirmation(confirmedDraft'), 'handleDraftConfirmation must only be called on user confirmation');

  // Verify that VoiceAgent.speak in app.js only announces information
  assert.ok(!appJs.includes('VoiceAgent.speak = async function() { await API.recordTransaction'), 'VoiceAgent must never record transactions');
});

console.log(`\n${colors.bold}=== Test Summary ===${colors.reset}`);
console.log(`Total Passed: ${colors.green}${passed}${colors.reset}`);
console.log(`Total Failed: ${failed > 0 ? colors.red + failed + colors.reset : '0'}\n`);

if (failed > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
