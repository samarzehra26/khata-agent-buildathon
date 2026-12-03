/**
 * Khata Agent - Natural Language Command Parser (Milestone 2)
 *
 * Uses Google Gemini 3.5 Flash Lite via native fetch to parse Urdu, Roman Urdu,
 * and English Kiryana commands into structured transaction drafts.
 * Performs read-only customer matching against the Neon PostgreSQL database.
 *
 * SAFETY GUARANTEES:
 * 1. NEVER exposes GEMINI_API_KEY to frontend or in error responses.
 * 2. NEVER creates or modifies database records (read-only queries only).
 * 3. NEVER trusts AI confidence score alone to execute actions.
 * 4. Represents monetary values using exact integer Paisas (Money.toPaisa).
 * 5. Requires explicit human confirmation before saving any transaction.
 */

const { query, Money } = require('../utils/db');

const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

// Financial and validation limits matching transactions API
const MAX_AMOUNT_PKR = 10000000; // Rs. 10,000,000 (10 million PKR)
const MAX_AMOUNT_PAISA = Money.toPaisa(MAX_AMOUNT_PKR); // 1,000,000,000 Paisa
const MAX_MESSAGE_LENGTH = 500; // Maximum allowed characters for input command

// Strict parser system prompt
const SYSTEM_INSTRUCTION = `You are a Kiryana (Pakistani grocery store) AI parser for Khata Agent.
The shopkeeper speaks or writes in Urdu (اردو), Roman Urdu, or English.
Your task: Analyze the command and extract the transaction details.

Intents:
- "udhaar": Customer took items on credit or store is recording a credit sale.
  Examples:
  * "Ali ne 500 rupay ka udhaar liya" / "Ali ne 500 ka sauda udhaar liya"
  * "Ali ka udhaar 500 hai" / "Ali ka 500 udhaar hai" / "Ali ka 500 rupay udhaar"
  * "Ali ko 1200 ka sauda udhaar diya" / "Rashid ko udhaar diya 500"
  * "Ali ka maal udhaar gaya 500" / "500 ka udhaar likho Ali ka"
  * "Ali ka udhaar likho" / "Ali ka udhaar add karo" (If amount is missing, intent is STILL "udhaar", set amount to null)
  * Urdu script: "علی نے 500 روپے کا ادھار لیا", "علی کا ادھار 500 ہے", "علی کو 500 کا سامان ادھار دیا", "علی کا ادھار لکھو"
  CRITICAL: Statements stating an udhaar amount (e.g. "Ali ka udhaar 500 hai", "علی کا ادھار 500 ہے") or recording udhaar MUST be classified as "udhaar", NEVER as "inquiry".

- "payment": Customer paid money / credit wasooli / debt settlement.
  Examples:
  * "Ali ne 200 wapas kiye" / "Ali ne 500 jama karwaye" / "Rashid se 1000 wasool hue" / "Ali ne 500 ada kiye"
  * Urdu script: "علی نے 200 روپے واپس کیے", "رشید سے 1000 روپے وصول ہوئے"

- "inquiry": Strictly checking customer existing balance, ledger, or account status.
  Inquiries ALWAYS contain interrogative or balance check keywords (e.g. "kitna", "baaqi", "balance", "khata dikhao", "status", "check karo", "کتنا", "بقایا", "بیلنس", "کھاتہ").
  Examples:
  * "Show me Ahmed's remaining balance"
  * "Tariq ka kitna udhaar baaqi hai?" / "Tariq ka baaqi balance kitna hai?"
  * "Ali ne kitna udhaar liya?" / "Ali ko kitna payment diya tha?"
  * "Aslam ka khata dikhao" / "Ali ka hisaab check karo" / "Ali ka hisaab batao"
  * Urdu script: "طارق کا کتنا بقایا ہے؟", "علی نے کتنا ادھار لیا؟", "اسلم کا کھاتہ دکھاؤ"
  Do NOT classify commands with recording verbs ("likho", "add karo", "darj karo", "لکھو", "درج کرو") or credit statements ("Ali ka udhaar 500 hai", "Ali ne 500 ka udhaar liya") as inquiry.

- "unknown": Greetings, general chat, or queries completely unrelated to shop ledger.

Extraction Rules:
1. customer_name: Extract the customer's exact name as mentioned, preserving any special characters (e.g. "Ali", "Master Aslam", "Ahmed", "Customer%_\\"). If no customer is named, set to null.
2. amount: Extract the numerical amount in PKR.
   - If a negative number is explicitly stated (e.g. "-500"), preserve the negative sign so the validator can reject it.
   - If missing, or if intent is "inquiry", set to null.
   - If intent is "udhaar" or "payment" and an amount is stated (e.g. "Ali ka udhaar 500 hai"), you MUST extract that number (e.g. 500).
3. description: Grocery items or note (e.g. "rashan", "aata aur cheeni", "cooking oil", "remaining balance inquiry"). If none mentioned, set to null.
4. summary_urdu: 1-sentence explanation in Urdu script.
5. summary_roman_urdu: 1-sentence explanation in Roman Urdu.
6. summary_english: 1-sentence explanation in English.
7. confidence: Floating point confidence between 0.0 and 1.0.

Respond strictly with a JSON object matching this schema:
{
  "intent": "udhaar" | "payment" | "inquiry" | "unknown",
  "customer_name": string | null,
  "amount": number | null,
  "description": string | null,
  "confidence": number,
  "summary_urdu": string,
  "summary_roman_urdu": string,
  "summary_english": string
}`;

/**
 * Normalize Arabic-Indic (٠-٩) and Urdu (۰-۹) numerals to standard Western digits (0-9).
 * Also normalizes Arabic decimal separator (٫) to dot (.) and unicode minus (−) to hyphen (-).
 * Preserves decimal places and negative signs for downstream validation.
 * @param {string|number} input
 * @returns {string|number}
 */
function normalizeNumerals(input) {
  if (input === null || input === undefined) return '';
  if (typeof input === 'number') return input;
  const str = String(input).trim();
  return str
    .replace(/[٠-٩]/g, d => String.fromCharCode(d.charCodeAt(0) - 0x0660 + 48))
    .replace(/[۰-۹]/g, d => String.fromCharCode(d.charCodeAt(0) - 0x06F0 + 48))
    .replace(/٫/g, '.')
    .replace(/−/g, '-');
}

/**
 * Escape SQL LIKE/ILIKE special wildcard characters (%, _, \)
 * @param {string} str
 * @returns {string}
 */
function escapeSqlLike(str) {
  return str.replace(/([%_\\])/g, '\\$1');
}

/**
 * Perform safe, read-only customer matching against Neon PostgreSQL
 * @param {string} rawName
 * @returns {Promise<{ status: 'exact'|'unambiguous'|'ambiguous'|'not_found', customer: object|null, candidates: Array }>}
 */
async function matchCustomer(rawName) {
  if (!rawName || typeof rawName !== 'string' || !rawName.trim()) {
    return { status: 'not_found', customer: null, candidates: [] };
  }

  const cleanName = rawName.trim();
  const escapedName = escapeSqlLike(cleanName);

  // Search by exact match ($1) and parameterized escaped ILIKE substring ($2)
  // Keeps all queries parameterized and escapes LIKE wildcards safely.
  const sql = `
    SELECT id, name, urdu_name, phone, balance, status
    FROM customers
    WHERE LOWER(name) = LOWER($1)
       OR LOWER(COALESCE(urdu_name, '')) = LOWER($1)
       OR name ILIKE '%' || $2 || '%' ESCAPE '\\'
       OR COALESCE(urdu_name, '') ILIKE '%' || $2 || '%' ESCAPE '\\'
    LIMIT 10
  `;

  const result = await query(sql, [cleanName, escapedName]);
  const rows = result.rows || [];

  if (rows.length === 0) {
    return { status: 'not_found', customer: null, candidates: [] };
  }

  // 1. Check for exact case-insensitive match
  const exactMatches = rows.filter(r =>
    r.name.toLowerCase() === cleanName.toLowerCase() ||
    (r.urdu_name && r.urdu_name.trim().toLowerCase() === cleanName.toLowerCase())
  );

  if (exactMatches.length === 1) {
    return { status: 'exact', customer: exactMatches[0], candidates: [exactMatches[0]] };
  }

  if (exactMatches.length > 1) {
    return { status: 'ambiguous', customer: null, candidates: exactMatches };
  }

  // 2. Substring / partial match evaluation
  if (rows.length === 1) {
    return { status: 'unambiguous', customer: rows[0], candidates: [rows[0]] };
  }

  // Multiple substring matches found -> Ambiguous, requires clarification
  return { status: 'ambiguous', customer: null, candidates: rows };
}

/**
 * Main Netlify Function Handler
 */
exports.handler = async (event) => {
  // CORS Headers
  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS'
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers, body: '' };
  }

  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({ success: false, message: 'Method not allowed. Use POST.' })
    };
  }

  try {
    const body = JSON.parse(event.body || '{}');
    const action = body.action || 'parse';
    const message = (body.text || body.message || '').trim();

    if (!message) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({
          success: false,
          code: 'MISSING_COMMAND',
          message: action === 'romanize'
            ? 'Please provide Urdu text to romanize.'
            : 'Please provide a message or voice command to parse.'
        })
      };
    }

    if (message.length > MAX_MESSAGE_LENGTH) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({
          success: false,
          code: 'MESSAGE_TOO_LONG',
          message: `Command exceeds the maximum allowed length of ${MAX_MESSAGE_LENGTH} characters.`,
          length: message.length,
          maxLength: MAX_MESSAGE_LENGTH
        })
      };
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      console.error('Gemini API Error: GEMINI_API_KEY is not configured on the server.');
      return {
        statusCode: 500,
        headers,
        body: JSON.stringify({
          success: false,
          code: 'AI_NOT_CONFIGURED',
          message: 'Gemini AI integration is not configured on this server.'
        })
      };
    }

    // Call Gemini 3.5 Flash Lite using native Node.js fetch with 10s abort timeout and retry on transient 429/503
    const apiUrl = `${GEMINI_ENDPOINT}?key=${encodeURIComponent(apiKey)}`;
    const promptPayload = action === 'romanize'
      ? {
          contents: [
            {
              parts: [
                {
                  text: `You are a transliterator for Pakistani Kiryana Khata Agent.
Convert the given Urdu script text into natural, easy-to-pronounce Roman Urdu suitable for an English text-to-speech voice.
Do not translate to English; write it in Roman Urdu (e.g. "Ali ke khate mein 500 rupay udhaar darj ho gaya").
Respond strictly with JSON:
{ "roman_urdu": string }

Urdu text:
"${message}"`
                }
              ]
            }
          ],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json'
          }
        }
      : {
          contents: [
            {
              parts: [
                { text: `${SYSTEM_INSTRUCTION}\n\nShopkeeper command:\n"${message}"` }
              ]
            }
          ],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json'
          }
        };

    let geminiResponse;
    const maxRetries = 3;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        geminiResponse = await fetch(apiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(promptPayload),
          signal: AbortSignal.timeout(15000)
        });

        // If 429 or 503 (rate limit or high demand spike), wait and retry
        if ((geminiResponse.status === 429 || geminiResponse.status === 503) && attempt < maxRetries) {
          const delay = (attempt + 1) * 1500;
          console.warn(`Gemini returned status ${geminiResponse.status}. Retrying in ${delay}ms...`);
          await new Promise(res => setTimeout(res, delay));
          continue;
        }
        break;
      } catch (fetchErr) {
        const isTimeout = fetchErr.name === 'TimeoutError' || fetchErr.name === 'AbortError';
        if (attempt < maxRetries) {
          const delay = (attempt + 1) * 1500;
          console.warn(`Gemini fetch error: ${fetchErr.message}. Retrying in ${delay}ms...`);
          await new Promise(res => setTimeout(res, delay));
          continue;
        }
        console.error('Gemini Network Error:', isTimeout ? 'Request timed out after 15s' : fetchErr.message);
        return {
          statusCode: 504,
          headers,
          body: JSON.stringify({
            success: false,
            code: isTimeout ? 'AI_TIMEOUT' : 'AI_NETWORK_ERROR',
            message: isTimeout
              ? 'Gemini AI service timed out. Please try again.'
              : 'Could not connect to Gemini AI service.'
          })
        };
      }
    }

    if (!geminiResponse.ok) {
      const errorJson = await geminiResponse.json().catch(() => ({}));
      console.error('Gemini API Error Response:', errorJson.error?.message || geminiResponse.statusText);
      return {
        statusCode: 502,
        headers,
        body: JSON.stringify({
          success: false,
          code: 'AI_SERVICE_ERROR',
          message: 'The AI parser service encountered an error. Please try again.'
        })
      };
    }

    const geminiData = await geminiResponse.json();
    const candidateParts = geminiData.candidates?.[0]?.content?.parts || [];
    const textPart = candidateParts.find(p => typeof p.text === 'string' && p.text.trim());

    if (!textPart) {
      return {
        statusCode: 422,
        headers,
        body: JSON.stringify({
          success: false,
          code: 'AI_EMPTY_RESPONSE',
          message: 'AI model returned an empty response.'
        })
      };
    }

    let parsed;
    try {
      parsed = JSON.parse(textPart.text);
    } catch (parseErr) {
      // Defensive JSON repair: fix unescaped raw backslashes emitted by LLMs in text fields
      try {
        const sanitizedJson = textPart.text.replace(/\\(?![\\"/bfnrt]|u[0-9a-fA-F]{4})/g, '\\\\');
        parsed = JSON.parse(sanitizedJson);
      } catch (secondErr) {
        console.error('JSON Parse Error from Gemini output:', textPart.text);
        return {
          statusCode: 422,
          headers,
          body: JSON.stringify({
            success: false,
            code: 'AI_MALFORMED_JSON',
            message: 'Failed to parse AI output into structured JSON.'
          })
        };
      }
    }

    // Handle standalone romanization requests without database queries
    if (action === 'romanize') {
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({
          success: true,
          original_text: message,
          roman_urdu: (parsed.roman_urdu || '').trim()
        })
      };
    }

    const normalizedMessage = normalizeNumerals(message);

    // Validate extracted intent
    const validIntents = ['udhaar', 'payment', 'inquiry', 'unknown'];
    let intent = validIntents.includes(parsed.intent) ? parsed.intent : 'unknown';
    const customerName = (parsed.customer_name || '').trim();
    let rawAmount = (parsed.amount !== null && parsed.amount !== undefined)
      ? normalizeNumerals(parsed.amount)
      : parsed.amount;

    // Context-aware intent guard:
    // 1. Imperative recording commands (e.g. likho, darj karo, add karo) - directly instructing to write down / save
    const hasImperativeRecordingVerb = /\b(likho|likh\s*do|likhein|darj\s*karo|darj\s*karein|add\s*karo|daal\s*do)\b|[\u0600-\u06FF]*(لکھو|لکھ\s*دو|درج\s*کرو|درج\s*کریں|درج|ایڈ\s*کرو|ایڈ|ڈالو|ڈال\s*دو)[\u0600-\u06FF]*/i.test(normalizedMessage);

    // 2. Interrogative quantity words (e.g. kitna, kitne, kitni) - strictly asking "how much?"
    const hasAskingQuantity = /\b(kitna|kitne|kitni)\b|[\u0600-\u06FF]*(کتنا|کتنے|کتنی)[\u0600-\u06FF]*/i.test(normalizedMessage);

    // 3. Ledger/status inquiry phrases (e.g. hisaab batao, balance batao, khata dikhao, check karo)
    const hasLedgerInquiry = /\b(baaqi|baqi|balance|khata\s+dikhao|status|hisaab\s+batao|balance\s+batao|check\s+karo)\b|[\u0600-\u06FF]*(بقایا|بیلنس|کھاتہ\s*دکھاؤ|حساب\s*بتاؤ|دیکھو)[\u0600-\u06FF]*/i.test(normalizedMessage);

    // A command is a genuine balance inquiry IF:
    // - It asks for quantity ("kitna/kitne/kitni") without an imperative recording verb (e.g. "Ali ne kitna udhaar liya?", "Ali ko kitna payment diya tha?")
    // - OR it requests ledger status without an imperative recording verb (e.g. "Ali ka hisaab batao")
    const isGenuineBalanceInquiry = (hasAskingQuantity && !hasImperativeRecordingVerb) ||
      (hasLedgerInquiry && !hasImperativeRecordingVerb);

    // 3. Explicit Udhaar context (recording credit or asserting udhaar amount)
    // Matches: "udhaar likho", "udhaar diya", "udhaar liya", "maal udhaar", "500 ka udhaar", "ka udhaar 500", "ادھار لکھو", "ادھار 500", etc.
    const hasExplicitUdhaarContext = /\b(udhaar\s+likho|udhaar\s+add|udhaar\s+darj|udhaar\s+diya|udhaar\s+liya|maal\s+udhaar|sauda\s+udhaar|ka\s+udhaar\s+\d+|\d+\s+(?:rupay|rs|rupees|ka)?\s*udhaar)\b|[\u0600-\u06FF]*(ادھار\s*لکھو|ادھار\s*درج|ادھار\s*دیا|ادھار\s*لیا|مال\s*ادھار|سودا\s*ادھار|ادھار\s*\d+|\d+\s*ادھار)[\u0600-\u06FF]*/i.test(normalizedMessage);

    // 4. Explicit Payment context (recording customer repayment/wasooli)
    const hasExplicitPaymentContext = /\b(wapas\s+kiye|wapis\s+kiye|wapas\s+kar|wasool\s+hue|wasool\s+kiye|jama\s+karwaye|jama\s+kiye|ada\s+kiye|wasooli\s+likho|wasooli\s+darj)\b|[\u0600-\u06FF]*(واپس\s*کیے|واپس\s*کر|وصول\s*ہوئے|وصول\s*کیے|جمع\s*کروائے|جمع\s*کیے|ادا\s*کیے|وصولی\s*لکھو)[\u0600-\u06FF]*/i.test(normalizedMessage);

    // Helper to safely recover numbers from normalized message if Gemini misclassified and omitted/stripped the amount
    const recoverAmountFromMessage = () => {
      // Prioritize numbers with currency or udhaar context, then any numeric token (preserving optional negative sign and decimals)
      const currencyMatch = normalizedMessage.match(/(-?\d+(?:\.\d+)?)\s*(?:rupay|rs|rupees|روپے)/i);
      const udhaarMatch = normalizedMessage.match(/(?:udhaar|ادھار)\s*(-?\d+(?:\.\d+)?)|(-?\d+(?:\.\d+)?)\s*(?:ka\s+)?(?:udhaar|ادھار)/i);
      const generalMatch = normalizedMessage.match(/(?:^|[^\d.])(-?\d+(?:\.\d+)?)/);
      const matched = currencyMatch || udhaarMatch || generalMatch;
      if (matched) {
        const valStr = matched[1] || matched[2];
        if (valStr !== undefined && valStr !== '') {
          return Number(valStr);
        }
      }
      return null;
    };

    if (isGenuineBalanceInquiry) {
      intent = 'inquiry';
      rawAmount = null;
    } else {
      if (hasExplicitUdhaarContext) {
        intent = 'udhaar';
        if (rawAmount === null || rawAmount === undefined) {
          rawAmount = recoverAmountFromMessage();
        }
      } else if (hasExplicitPaymentContext) {
        intent = 'payment';
        if (rawAmount === null || rawAmount === undefined) {
          rawAmount = recoverAmountFromMessage();
        }
      }
    }

    const description = (parsed.description || '').trim() || null;
    const confidence = typeof parsed.confidence === 'number' ? Math.min(Math.max(parsed.confidence, 0), 1) : 0.5;

    // Financial precision: parse amount safely into integer Paisa
    let amountPaisa = null;
    let amountPKR = null;
    let isAmountValid = true;
    let amountError = null;

    if (rawAmount !== null && rawAmount !== undefined) {
      const numAmount = Number(rawAmount);
      if (!Number.isFinite(numAmount)) {
        isAmountValid = false;
        amountError = 'Amount is not a valid finite number.';
      } else if (numAmount < 0) {
        isAmountValid = false;
        amountError = 'Amount cannot be negative.';
      } else if (numAmount === 0 && intent !== 'inquiry') {
        isAmountValid = false;
        amountError = 'Transaction amount must be greater than zero.';
      } else if (numAmount > MAX_AMOUNT_PKR) {
        isAmountValid = false;
        amountError = `Transaction amount cannot exceed Rs. ${MAX_AMOUNT_PKR.toLocaleString('en-PK')}.`;
      } else {
        amountPaisa = Money.toPaisa(numAmount);
        if (amountPaisa <= 0 && intent !== 'inquiry') {
          isAmountValid = false;
          amountError = 'Transaction amount must be greater than zero.';
        } else if (amountPaisa > MAX_AMOUNT_PAISA) {
          isAmountValid = false;
          amountError = `Transaction amount cannot exceed Rs. ${MAX_AMOUNT_PKR.toLocaleString('en-PK')}.`;
        } else {
          amountPKR = Money.fromPaisa(amountPaisa);
        }
      }
    } else {
      // Amount was not provided
      if (intent === 'udhaar' || intent === 'payment') {
        isAmountValid = false;
        amountError = 'Amount is missing from command.';
      }
    }

    // Read-only customer matching in Neon PostgreSQL
    let customerMatch = {
      status: 'not_found',
      customer: null,
      candidates: []
    };

    if (customerName) {
      customerMatch = await matchCustomer(customerName);
    }

    // Determine safe next action and build response contract
    let actionRequired = 'confirmation';
    let userNotice = null;
    let balanceInquiryDetails = null;

    if (intent === 'unknown') {
      actionRequired = 'unknown';
      userNotice = 'Could not understand transaction intent. Please specify udhaar, wasooli, or balance inquiry.';
    } else if (!isAmountValid && (intent === 'udhaar' || intent === 'payment')) {
      actionRequired = amountError === 'Amount is missing from command.' ? 'missing_amount' : 'invalid_amount';
      userNotice = amountError;
    } else if (!customerName) {
      actionRequired = 'missing_customer';
      userNotice = 'Customer name is missing from the command.';
    } else if (customerMatch.status === 'not_found') {
      actionRequired = 'customer_not_found';
      userNotice = `No customer named "${customerName}" was found in your records. Would you like to add them?`;
    } else if (customerMatch.status === 'ambiguous') {
      actionRequired = 'clarification';
      userNotice = `Multiple customers matched "${customerName}". Please select which customer you meant.`;
    } else if (intent === 'inquiry') {
      actionRequired = 'inquiry_result';
      const cust = customerMatch.customer;
      const custPaisa = Money.toPaisa(cust.balance);
      const formattedBalance = Money.fromPaisa(custPaisa);
      balanceInquiryDetails = {
        customer_id: cust.id,
        customer_name: cust.name,
        urdu_name: cust.urdu_name,
        phone: cust.phone,
        current_balance_pkr: formattedBalance,
        current_balance_paisa: custPaisa,
        status: cust.status
      };
      userNotice = `${cust.name} ka baqaya balance Rs. ${Number(formattedBalance).toLocaleString('en-PK', { minimumFractionDigits: 2 })} hai.`;
    } else {
      // Valid udhaar or payment with unambiguous customer and valid amount
      actionRequired = 'confirmation';
      const actionVerb = intent === 'udhaar' ? 'udhaar dena' : 'wasooli lena';
      userNotice = `Kia aap ${customerMatch.customer.name} ke khate mein Rs. ${amountPKR} ${actionVerb} record karna chahte hain?`;
    }

    // Proactive excessive payment warning check (Read-only notice, does not replace transactions API)
    let isExcessivePayment = false;
    let excessiveWarning = null;

    if (intent === 'payment' && customerMatch.customer && isAmountValid && amountPaisa !== null) {
      const currentBalancePaisa = Money.toPaisa(customerMatch.customer.balance);
      if (amountPaisa > currentBalancePaisa) {
        isExcessivePayment = true;
        const formattedCustBalance = Money.fromPaisa(currentBalancePaisa);
        excessiveWarning = `Warning: Payment amount (Rs. ${amountPKR}) exceeds customer's outstanding balance (Rs. ${formattedCustBalance}).`;
        userNotice = `Khabardaar: Wasooli ki raqam (Rs. ${amountPKR}) ${customerMatch.customer.name} ke kul baqaya udhaar (Rs. ${formattedCustBalance}) se zyada hai.`;
      }
    }

    // Construct final validated response (No database mutations performed)
    const responsePayload = {
      success: true,
      original_command: message,
      parsed: {
        intent,
        customer_name: customerName || null,
        amount_pkr: amountPKR,
        amount_paisa: amountPaisa,
        is_amount_valid: isAmountValid,
        description,
        confidence,
        summary_urdu: parsed.summary_urdu || '',
        summary_roman_urdu: parsed.summary_roman_urdu || '',
        summary_english: parsed.summary_english || ''
      },
      customer_match: {
        status: customerMatch.status,
        search_term: customerName,
        customer: customerMatch.customer ? {
          id: customerMatch.customer.id,
          name: customerMatch.customer.name,
          urdu_name: customerMatch.customer.urdu_name,
          phone: customerMatch.customer.phone,
          current_balance: customerMatch.customer.balance,
          status: customerMatch.customer.status
        } : null,
        candidates: customerMatch.candidates.map(c => ({
          id: c.id,
          name: c.name,
          urdu_name: c.urdu_name,
          phone: c.phone,
          current_balance: c.balance
        }))
      },
      action_required: actionRequired,
      notice: userNotice,
      is_excessive: isExcessivePayment,
      excessive_warning: excessiveWarning,
      inquiry: balanceInquiryDetails,
      // Draft object ready for confirmation modal/prompt
      draft: (actionRequired === 'confirmation') ? {
        customerId: customerMatch.customer.id,
        customerName: customerMatch.customer.name,
        type: intent,
        amount: amountPKR,
        amount_paisa: amountPaisa,
        description: description || (intent === 'udhaar' ? 'Udhaar purchase' : 'Cash payment'),
        is_excessive: isExcessivePayment,
        excessive_warning: excessiveWarning
      } : null
    };

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify(responsePayload)
    };
  } catch (err) {
    console.error('Unhandled parse-command error:', err.message);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({
        success: false,
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected error occurred while processing the command.'
      })
    };
  }
};
