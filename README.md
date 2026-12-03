# Khata Agent (Udhaar Edition) 📒

An AI-powered digital khata application tailored for small kiryana store owners in Pakistan. Built for Google DevFest Buildathon.

---

## 🏗️ Technology Stack

- **Frontend**: Vanilla HTML5, CSS3, JavaScript (No frameworks)
- **Backend**: Netlify Functions (Serverless Node.js)
- **Database**: Netlify Blobs (Key-value store)
- **AI Engine**: Google Gemini API
- **Deployment & Hosting**: Netlify

---

## 📁 Project Structure

```text
khata-agent/
├── .env.example              # Environment variables template (API keys)
├── netlify.toml              # Netlify build and routing configuration
├── package.json              # Project metadata & backend dependencies
├── README.md                 # Project documentation & local setup instructions
│
├── public/                   # Frontend assets served by Netlify
│   ├── index.html            # Main ledger UI entry point
│   ├── css/
│   │   └── style.css         # Responsive styling for kiryana shop workflow
│   ├── js/
│   │   ├── api.js            # Reusable API fetch helper for backend endpoints
│   │   ├── ui.js             # Reusable UI rendering and update helpers
│   │   └── app.js            # Main frontend application logic and event handlers
│   └── assets/               # Static images and icons
│
└── netlify/                  # Serverless backend and database utilities
    ├── functions/
    │   └── health.js         # Backend healthcheck endpoint
    └── utils/
        └── db.js             # Netlify Blobs database connector stub
```

---

## 📋 File Descriptions

| File / Folder | Purpose |
| :--- | :--- |
| `public/index.html` | Clean, accessible dashboard showing stats (total customers, udhaar due) and khata entry panel. |
| `public/css/style.css` | Minimalist responsive CSS tailored for Kiryana dashboard with Urdu font support. |
| `public/js/api.js` | Modular HTTP client targeting `/.netlify/functions/*` endpoints. |
| `public/js/ui.js` | Helper functions for UI rendering, alerts, and dynamic stats updates. |
| `public/js/app.js` | Frontend controller that wires UI events and initializes the application. |
| `netlify/functions/` | Holds serverless functions (e.g. `health.js`, and future AI/khata functions). |
| `netlify/utils/db.js` | Reusable database access module for Netlify Blobs. |
| `netlify.toml` | Directs Netlify on public directory publishing and serverless functions location. |
| `.env.example` | Template to configure `GEMINI_API_KEY` safely without hardcoding secrets. |

---

## 🚀 How to Run Locally

### Prerequisites
- [Node.js](https://nodejs.org/) (v18 or newer recommended)
- Netlify CLI (recommended for full local serverless & Blobs simulation)

### Option 1: Full Serverless Environment (Recommended)
1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the local Netlify dev server:
   ```bash
   npx netlify dev
   ```
   This serves the frontend at `http://localhost:8888` and automatically mounts your Netlify functions at `http://localhost:8888/.netlify/functions/`.

### Option 2: Frontend-Only Quick Preview
You can serve the static frontend using any simple static HTTP server:
```bash
npx serve public
```
Or open `public/index.html` directly in your browser.
