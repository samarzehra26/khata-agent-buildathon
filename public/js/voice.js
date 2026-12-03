/**
 * Khata Agent - Voice Agent Module (Speech-to-Text & Text-to-Speech)
 * 
 * Manages:
 * 1. Speech-to-Text lifecycle (Web Speech API):
 *    - Detects browser SpeechRecognition / webkitSpeechRecognition
 *    - Primary language: 'ur-PK' with graceful fallbacks ('ur', 'en-PK')
 *    - Audio state management (idle, listening, processing)
 *    - Permission & error handling
 * 2. Text-to-Speech lifecycle (Web SpeechSynthesis API):
 *    - Detects browser window.speechSynthesis
 *    - Dynamically queries available voices and listens for voiceschanged
 *    - Selects Urdu voice ('ur-PK', 'ur') when available
 *    - Transparent fallback voice selection without claiming fluency
 *    - Mute/Unmute state persistence
 *    - Stop speaking control
 *    - Duplicate, empty, and technical error speech filtering
 *    - Markup/HTML stripping for clean spoken output
 */

const VoiceAgent = {
  // Speech-to-Text State
  recognition: null,
  isListening: false,
  currentLanguage: 'ur-PK',
  fallbackLanguages: ['ur-PK', 'ur', 'en-PK'],
  fallbackIndex: 0,
  userStopped: false,
  transcriptReceived: false,

  // Text-to-Speech State
  synth: typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null,
  voices: [],
  selectedVoice: null,
  isUrduVoiceAvailable: false,
  isMuted: false,
  isSpeaking: false,
  lastSpokenText: '',

  // Callbacks
  onTranscript: null,
  onStateChange: null,
  onError: null,
  onSpeakStateChange: null,

  /**
   * Check if browser supports SpeechRecognition (STT)
   * @returns {boolean}
   */
  isSupported() {
    return typeof window !== 'undefined' && Boolean(
      window.SpeechRecognition || window.webkitSpeechRecognition
    );
  },

  /**
   * Check if browser supports SpeechSynthesis (TTS)
   * @returns {boolean}
   */
  isTtsSupported() {
    return typeof window !== 'undefined' && Boolean(
      window.speechSynthesis && window.SpeechSynthesisUtterance
    );
  },

  /**
   * Initialize speech recognition instance with language and listeners
   */
  init(options = {}) {
    if (!this.isSupported()) {
      return false;
    }

    if (this.recognition && this.isListening) {
      try {
        this.recognition.abort();
      } catch (_) {}
    }

    this.isListening = false;
    this.userStopped = false;
    this.transcriptReceived = false;

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    this.recognition = new SpeechRecognition();

    this.currentLanguage = options.lang || this.fallbackLanguages[this.fallbackIndex] || 'ur-PK';
    this.recognition.lang = this.currentLanguage;
    this.recognition.continuous = false;
    this.recognition.interimResults = true;
    this.recognition.maxAlternatives = 1;

    this.onTranscript = options.onTranscript || null;
    this.onStateChange = options.onStateChange || null;
    this.onError = options.onError || null;

    this._bindEvents();
    return true;
  },

  /**
   * Bind event handlers to speech recognition instance
   */
  _bindEvents() {
    if (!this.recognition) return;

    this.recognition.onstart = () => {
      this.isListening = true;
      this.userStopped = false;
      this.transcriptReceived = false;
      if (typeof this.onStateChange === 'function') {
        this.onStateChange('listening', { lang: this.currentLanguage });
      }
    };

    this.recognition.onresult = (event) => {
      let interimTranscript = '';
      let finalTranscript = '';

      for (let i = event.resultIndex; i < event.results.length; ++i) {
        const item = event.results[i];
        if (item.isFinal) {
          finalTranscript += item[0].transcript;
        } else {
          interimTranscript += item[0].transcript;
        }
      }

      const activeText = (finalTranscript || interimTranscript).trim();
      if (activeText) {
        this.transcriptReceived = true;
      }

      if (typeof this.onTranscript === 'function') {
        this.onTranscript({
          transcript: activeText,
          isFinal: Boolean(finalTranscript && !interimTranscript)
        });
      }
    };

    this.recognition.onerror = (event) => {
      const err = event.error;
      this.isListening = false;

      // Handle specific error codes
      if (err === 'not-allowed' || err === 'service-not-allowed') {
        this._notifyError({
          code: 'PERMISSION_DENIED',
          message: 'Microphone permission denied. Barah-e-karam browser ki setting se microphone ki ijazat dein, ya text likh kar command bhejain.'
        });
      } else if (err === 'no-speech') {
        if (!this.userStopped) {
          this._notifyError({
            code: 'NO_SPEECH',
            message: 'Aap ki aawaz nahi suni ja saki. Barah-e-karam microphone ke qareeb bolain.'
          });
        }
      } else if (err === 'language-not-supported') {
        this._handleLanguageFallback();
      } else if (err === 'network') {
        this._notifyError({
          code: 'NETWORK_ERROR',
          message: 'Voice recognition network error. Internet connection check karein.'
        });
      } else if (err !== 'aborted') {
        this._notifyError({
          code: 'UNKNOWN_ERROR',
          message: `Voice error: ${err}`
        });
      }

      if (typeof this.onStateChange === 'function') {
        this.onStateChange('idle', { error: err });
      }
    };

    this.recognition.onend = () => {
      const wasListening = this.isListening;
      this.isListening = false;

      if (typeof this.onStateChange === 'function') {
        this.onStateChange('idle', {
          userStopped: this.userStopped,
          transcriptReceived: this.transcriptReceived
        });
      }
    };
  },

  /**
   * Attempt next fallback language if selected language is not supported by current browser
   */
  _handleLanguageFallback() {
    this.fallbackIndex++;
    if (this.fallbackIndex < this.fallbackLanguages.length) {
      const nextLang = this.fallbackLanguages[this.fallbackIndex];
      this.currentLanguage = nextLang;
      if (this.recognition) {
        this.recognition.lang = nextLang;
      }
      this._notifyError({
        code: 'LANGUAGE_FALLBACK',
        message: `Pehli zabaan dastiyaab nahi thi, ab "${nextLang}" par switch kiya gaya hai. Barah-e-karam dobara mic daba kar bolain.`,
        nextLanguage: nextLang
      });
    } else {
      this._notifyError({
        code: 'LANGUAGE_NOT_SUPPORTED',
        message: 'Aap ke browser mein Urdu speech recognition dastiyaab nahi hai. Aap text likh kar command bhej saktay hain.'
      });
    }
  },

  /**
   * Notify error listener if configured
   */
  _notifyError(errObj) {
    if (typeof this.onError === 'function') {
      this.onError(errObj);
    }
  },

  /**
   * Start listening for voice input
   */
  start() {
    if (!this.isSupported()) {
      this._notifyError({
        code: 'UNSUPPORTED_BROWSER',
        message: 'Aap ka browser Speech Recognition support nahi karta. Barah-e-karam Google Chrome ya Edge istemaal karein.'
      });
      return false;
    }

    if (!this.recognition) {
      this.init({
        onTranscript: this.onTranscript,
        onStateChange: this.onStateChange,
        onError: this.onError
      });
    }

    if (this.isListening) {
      return true;
    }

    try {
      this.userStopped = false;
      this.transcriptReceived = false;
      this.recognition.lang = this.currentLanguage;
      this.recognition.start();
      return true;
    } catch (err) {
      // If already started or aborting, reset and retry
      if (err.name === 'InvalidStateError') {
        try {
          this.recognition.stop();
        } catch (_) {}
      } else {
        this._notifyError({
          code: 'START_FAILED',
          message: err.message || 'Microphone start nahi ho saka.'
        });
      }
      return false;
    }
  },

  /**
   * Manually stop recording (shopkeeper tapped mic to finish)
   */
  stop() {
    this.userStopped = true;
    if (this.recognition && this.isListening) {
      try {
        this.recognition.stop();
      } catch (_) {}
    }
  },

  /**
   * Abort recording immediately without waiting for final result
   */
  abort() {
    this.userStopped = true;
    if (this.recognition) {
      try {
        this.recognition.abort();
      } catch (_) {}
    }
    this.isListening = false;
    if (typeof this.onStateChange === 'function') {
      this.onStateChange('idle', { aborted: true });
    }
  },

  /**
   * Toggle recording state
   */
  toggle() {
    if (this.isListening) {
      this.stop();
    } else {
      this.start();
    }
  },

  /* ------------------------------------------------------------------------
   * TEXT-TO-SPEECH (TTS) METHODS
   * ------------------------------------------------------------------------ */

  /**
   * Initialize speech synthesis subsystem
   * Sets up voice list, listens for asynchronous voiceschanged, and restores mute preference.
   * @param {object} options
   * @returns {boolean}
   */
  initTts(options = {}) {
    if (!this.isTtsSupported()) {
      return false;
    }

    this.synth = window.speechSynthesis;
    this.onSpeakStateChange = options.onSpeakStateChange || null;
    this.onVoicesReady = options.onVoicesReady || null;

    // Restore saved mute preference
    try {
      const savedMute = localStorage.getItem('khata_voice_muted');
      if (savedMute !== null) {
        this.isMuted = savedMute === 'true';
      }
    } catch (_) {}

    // Load voices
    this._loadVoices();

    const handleVoicesChanged = () => {
      this._loadVoices();
      if (typeof this.onVoicesReady === 'function') {
        this.onVoicesReady(this.getVoiceInfo());
      }
    };

    // Listen for asynchronous voice changes
    if (this.synth && typeof this.synth.addEventListener === 'function') {
      this.synth.addEventListener('voiceschanged', handleVoicesChanged);
    } else if (this.synth) {
      this.synth.onvoiceschanged = handleVoicesChanged;
    }

    return true;
  },

  /**
   * Scan voices for Urdu and configure fallback voice
   * @private
   */
  _loadVoices() {
    if (!this.synth) return;
    try {
      this.voices = this.synth.getVoices() || [];
    } catch (_) {
      this.voices = [];
    }

    if (!Array.isArray(this.voices) || this.voices.length === 0) {
      this.selectedVoice = null;
      this.isUrduVoiceAvailable = false;
      return;
    }

    // 1. Check for dedicated Urdu voice
    const urduVoice = this.voices.find(v => {
      const lang = (v.lang || '').toLowerCase().replace('_', '-');
      return lang === 'ur-pk' || lang === 'ur' || lang.startsWith('ur-');
    });

    if (urduVoice) {
      this.selectedVoice = urduVoice;
      this.isUrduVoiceAvailable = true;
    } else {
      this.isUrduVoiceAvailable = false;
      // 2. Select appropriate fallback voice (e.g. English Pakistani, default, or first available)
      const fallbackVoice = this.voices.find(v => {
        const lang = (v.lang || '').toLowerCase().replace('_', '-');
        return lang.startsWith('en-pk') || lang.startsWith('en-') || v.default;
      }) || this.voices[0] || null;

      this.selectedVoice = fallbackVoice;
    }
  },

  /**
   * Get current voice metadata
   * @returns {object}
   */
  getVoiceInfo() {
    return {
      isSupported: this.isTtsSupported(),
      isUrduAvailable: this.isUrduVoiceAvailable,
      selectedVoiceName: this.selectedVoice ? this.selectedVoice.name : null,
      selectedVoiceLang: this.selectedVoice ? this.selectedVoice.lang : null,
      isMuted: this.isMuted,
      isSpeaking: this.isSpeaking,
      totalVoicesLoaded: this.voices.length
    };
  },

  /**
   * Toggle mute state for spoken AI responses
   * @returns {boolean} New mute state (true = muted, false = unmuted)
   */
  toggleMute() {
    return this.setMuted(!this.isMuted);
  },

  /**
   * Explicitly set mute state
   * @param {boolean} muted
   * @returns {boolean}
   */
  setMuted(muted) {
    this.isMuted = Boolean(muted);
    if (this.isMuted) {
      this.stopSpeaking();
    }
    try {
      localStorage.setItem('khata_voice_muted', String(this.isMuted));
    } catch (_) {}

    if (typeof this.onSpeakStateChange === 'function') {
      this.onSpeakStateChange(this.isSpeaking, {
        muted: this.isMuted
      });
    }

    return this.isMuted;
  },

  /**
   * Stop any currently active speech synthesis
   */
  stopSpeaking() {
    if (this.synth) {
      try {
        this.synth.cancel();
      } catch (_) {}
    }
    this.isSpeaking = false;
    if (typeof this.onSpeakStateChange === 'function') {
      this.onSpeakStateChange(false, { stopped: true });
    }
  },

  /**
   * Check if text contains Urdu/Arabic script Unicode characters
   * @param {string} text
   * @returns {boolean}
   */
  containsUrduScript(text) {
    if (typeof text !== 'string') return false;
    return /[\u0600-\u06FF]/.test(text);
  },

  /**
   * Sanitize text for clear speech synthesis
   * Strips HTML tags, entities, emojis, and symbols.
   * @param {string} text
   * @returns {string}
   * @private
   */
  _cleanSpeechText(text) {
    if (typeof text !== 'string') return '';
    return text
      .replace(/<[^>]+>/g, ' ') // Strip HTML tags
      .replace(/&bull;/gi, ' ')
      .replace(/&amp;/gi, ' and ')
      .replace(/&[a-z0-9#]+;/gi, ' ') // Strip HTML entities
      .replace(/[✨🤖👤✓⚠️⛔✗⏳📊📞💡]/gu, '') // Strip UI emojis/icons
      .replace(/(\d+)\.00(?!\d)/g, '$1') // Strip unnecessary .00 decimal endings (e.g. 500.00 -> 500)
      .replace(/[^\w\s\u0600-\u06FF.,!?'\-]/gu, ' ') // Preserve alphanumeric, Urdu unicode range & punctuation
      .replace(/\s+/g, ' ')
      .trim();
  },

  /**
   * Speak a text message aloud
   * Guards against:
   * - Unsupported SpeechSynthesis
   * - Absence of genuine Urdu voice (Buildathon Fallback: never speaks Urdu with English voice)
   * - Muted state
   * - Empty or whitespace text
   * - Duplicate consecutive messages
   * 
   * @param {string} text - Message to speak
   * @param {object} options - Optional overrides { force: boolean, rate: number, pitch: number }
   * @returns {boolean} Whether speech was initiated
   */
  speak(text, options = {}) {
    if (!this.isTtsSupported() || !this.synth) {
      return false;
    }

    // Buildathon Requirement: If no genuine Urdu voice is available on this device,
    // do not automatically speak Urdu responses using an English voice.
    if (!this.isUrduVoiceAvailable) {
      return false;
    }

    if (this.isMuted) {
      return false;
    }

    const cleanText = this._cleanSpeechText(text);
    if (!cleanText) {
      return false;
    }

    // Duplicate prevention: avoid speaking the exact same text twice in succession unless forced
    if (cleanText === this.lastSpokenText && !options.force) {
      return false;
    }

    // Stop any existing speech before starting new utterance
    this.stopSpeaking();

    this.lastSpokenText = cleanText;

    try {
      const UtteranceClass = window.SpeechSynthesisUtterance;
      const utterance = new UtteranceClass(cleanText);

      // Assign genuine Urdu voice and language tag
      if (this.selectedVoice) {
        utterance.voice = this.selectedVoice;
        utterance.lang = this.selectedVoice.lang || 'ur-PK';
      } else {
        utterance.lang = 'ur-PK';
      }

      utterance.rate = options.rate || 0.95;
      utterance.pitch = options.pitch || 1.0;

      utterance.onstart = () => {
        this.isSpeaking = true;
        if (typeof this.onSpeakStateChange === 'function') {
          this.onSpeakStateChange(true, {
            text: cleanText,
            isUrdu: true,
            voiceName: this.selectedVoice ? this.selectedVoice.name : null
          });
        }
      };

      utterance.onend = () => {
        this.isSpeaking = false;
        if (typeof this.onSpeakStateChange === 'function') {
          this.onSpeakStateChange(false, {
            text: cleanText,
            completed: true
          });
        }
      };

      utterance.onerror = (e) => {
        this.isSpeaking = false;
        if (typeof this.onSpeakStateChange === 'function') {
          this.onSpeakStateChange(false, {
            error: e ? e.error : 'unknown'
          });
        }
      };

      this.synth.speak(utterance);
      return true;
    } catch (err) {
      this.isSpeaking = false;
      return false;
    }
  }
};

// Export for module/test environments or attach to window
if (typeof module !== 'undefined' && module.exports) {
  module.exports = VoiceAgent;
}
if (typeof window !== 'undefined') {
  window.VoiceAgent = VoiceAgent;
}
