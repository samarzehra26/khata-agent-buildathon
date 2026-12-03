# Khata Agent — AI-Powered Digital Khata 🇵🇰

**An AI-powered digital ledger for small kiryana shop owners in Pakistan.**

Khata Agent helps shopkeepers manage customer credit (udhaar), record payments, understand transactions through natural language, and send payment reminders through WhatsApp.

**Built for the Google DevFest Buildathon.**

## 🚀 Live Demo

- **Live Application:** https://khata-agent-nine.vercel.app
- **GitHub Repository:** https://github.com/Fkyou197/khata-agent-buildathon

## 💡 The Problem

Many small shopkeepers in Pakistan still maintain customer credit records in paper notebooks. Managing outstanding balances, tracking payments, and remembering customer dues can be difficult and time-consuming.

Khata Agent brings this process into a digital ledger with AI-powered interaction designed around Urdu, Roman Urdu, and English.

## ✨ Key Features

- **Digital Khata Management:** Register customers, manage their profiles, and maintain individual transaction histories.
- **AI-Powered Transactions:** Use natural language in Urdu, Roman Urdu, or English to describe udhaar and payment transactions.
- **Smart Customer Matching:** Identifies customers and handles ambiguous names by asking for clarification.
- **Transaction Confirmation:** AI generates a transaction draft for review before saving.
- **Voice Input:** Speak commands using browser speech recognition.
- **Balance Inquiries:** Ask about a customer's outstanding balance using natural language.
- **WhatsApp Payment Reminders:** Generate personalized Roman Urdu reminders and open WhatsApp for manual sending.
- **Dashboard Analytics:** View customer records and outstanding balance information.
- **Ledger Integrity:** Uses PostgreSQL transactions and safeguards against duplicate transaction submissions.

## 🛠️ Technology Stack

| Component | Technology |
|---|---|
| Frontend | HTML5, CSS3, Vanilla JavaScript |
| Backend | Node.js serverless API handlers |
| AI Engine | Google Gemini API |
| Database | Neon PostgreSQL |
| Database Driver | Neon Serverless |
| Deployment | Vercel |
| Voice Input | Web Speech API |
| WhatsApp Integration | WhatsApp Click-to-Chat |

## 🧠 How the AI Works

1. The shopkeeper enters or speaks a command.
2. The command is sent securely to the backend.
3. Google Gemini interprets the request and extracts the transaction details.
4. The backend checks the customer against the database.
5. The application displays a transaction draft.
6. The shopkeeper reviews and confirms the transaction.
7. The backend saves the confirmed transaction to PostgreSQL.

AI interpretation does not directly modify the ledger. Transactions require explicit user confirmation.

## 📁 Project Structure

```text
khata-agent-buildathon/
├── api/
│   └── [...path].js
├── db/
│   ├── init.js
│   └── schema.sql
├── netlify/
│   ├── functions/
│   │   ├── customer.js
│   │   ├── customers.js
│   │   ├── health.js
│   │   ├── parse-command.js
│   │   └── transactions.js
│   └── utils/
│       └── db.js
├── public/
│   ├── index.html
│   ├── css/
│   └── js/
│       ├── api.js
│       ├── app.js
│       ├── ui.js
│       └── voice.js
├── tests/
├── vercel/
│   └── adapter.js
├── .env.example
├── .gitignore
├── package.json
└── vercel.json
```

## ⚙️ Environment Variables

The application requires these environment variables:

```env
DATABASE_URL=your_neon_database_connection_string
GEMINI_API_KEY=your_google_gemini_api_key
```

Keep these credentials private. Never commit your actual `.env` file to GitHub.

## 🗄️ Database Setup

1. Create a PostgreSQL database using Neon.
2. Configure the `DATABASE_URL` environment variable.
3. Install project dependencies using `npm install`.
4. Initialize the database schema using:

```bash
npm run db:init
```

## ☁️ Deployment

The application is deployed on Vercel.

Deployment configuration is provided through `vercel.json`. The Vercel API adapter connects the serverless API routes to the existing backend handlers.

Configure `DATABASE_URL` and `GEMINI_API_KEY` in the Vercel project environment settings before deployment.

## 🔒 Security Notes

- API credentials are stored in environment variables.
- Gemini API calls are handled on the backend.
- Transactions require explicit confirmation.
- Duplicate transaction submissions are guarded through idempotency checks.

**Note:** This buildathon project is a prototype. Authentication and multi-user data isolation are not yet implemented. Use test data rather than real customer financial information.

## 🎯 Project Goal

To make digital bookkeeping simpler and more accessible for small shopkeepers in Pakistan by combining traditional khata workflows with AI-powered natural language interaction.

---

**Khata Agent — Making digital bookkeeping easier, one transaction at a time.**