# OneStopMealPrep

**Indian & South Indian Grocery Tracker · Weekly Meal Planner · Shop Checklist · Batch Meal Prep · Recipe Guide · AI & Voice Co-pilot (PWA)**

OneStopMealPrep is a full-stack kitchen and grocery companion built around Indian and South Indian cooking workflows. Track your pantry stock, see what you can cook right now, plan your week by cuisine and appliances, organize shopping by local store type, and manage everything via chat or on-device voice.

---

## Features

- **Cook With What I Have (`Cook Now`)**: Ranks 59+ built-in Indian & South Indian recipes by live pantry match %, perishable urgency (`Use Soon`), meal type, cuisine, and cooking time. Includes full **Add Recipe**, **Edit Recipe**, **Duplicate**, **Delete**, and **Bulk Upload (JSON)**.
- **Kitchen Pantry**: Tracks ingredients across 5 categories (`Vegetables & Herbs`, `Groceries & Grains`, `Dairy & Paneer`, `Spice Box & Oils`, `Proteins`) with `Plenty` / `Low` / `Out` / `Use Soon` states, 1-tap **Stock Spice Box (14 Staples)**, perishable age nudges (`3d+ old`), **Bulk Upload (JSON / CSV)** with strict validation, and English + Tamil-in-English aliases.
- **6-Step Kitchen Wizard & Weekly Meal Planner**: Clickable 6-step onboarding wizard (servings & cooking days, priorities, interactive SVG kitchen appliances, dietary rules, dislikes, and cuisines). Generates a tailored weekly plan with slot locking, dish swapping, granular **Regenerate** options (by specific days and/or meals), and a **Weekly Grocery Gap (₹)** budget tracker.
- **Shop List Toolkit**: Automatically syncs missing/low meal plan items into customizable shop buckets (`Vegetable Shop`, `Grocery Store`, `Milk & Dairy`, `Quick Delivery`, or your own local store names), shows per-shop ₹ totals, generates Blinkit/Zepto/Instamart/BigBasket quick links, copies a WhatsApp-ready list, and restocks checked items back into your pantry in one tap.
- **Batch Meal Prep & Cook Mode**: Consolidates shared soaking, batter, gravy base, chutney, and chopping tasks across your week's recipes. Full-screen **Cook Mode** features step-by-step instructions, a multi-timer dock, live serving scaling, and household/metric unit toggling.
- **AI & On-Device Voice Co-pilot**:
  - Works **100% offline** via a local intent & Tamil/English alias engine (`Offline Smart`), or upgrades to **Gemini** when a `GEMINI_API_KEY` is provided.
  - **Voice Input**: Supports **Whisper ONNX** (`onnx-community/whisper-small` running on-device in a Web Worker, cached offline) and **Indian EN (Live)** `en-IN` speech recognition, plus on-device `en-IN` spoken replies.
- **PWA & Offline Queue**: Installable Progressive Web App with service worker caching and an offline write queue that syncs pantry/checklist updates automatically when reconnected.

---

## Tech Stack

| Layer | Technologies |
|-------|-------------|
| **Client** | React 19, TypeScript, Vite, Tailwind CSS v4, `lucide-react`, `@huggingface/transformers` (Whisper ONNX Web Worker) |
| **Server** | Node.js 24 (`node:sqlite` `DatabaseSync`), Express, Zod, `@google/genai` |
| **Tests** | Node built-in `node:test` + `supertest` (50 integration & validation tests) |

---

## Getting Started

### Prerequisites
- **Node.js 24+** (uses built-in `node:sqlite`)
- **npm 10+**

### Installation & Local Run

```bash
# 1. Install workspace dependencies
npm install

# 2. (Optional) Configure Gemini API key for live AI chat
cp server/.env.example server/.env
# Edit server/.env and set GEMINI_API_KEY=your_key (or set it in the app's Settings modal)

# 3. Start both server (port 3001) and client (port 5173)
npm run dev
```

Open **http://localhost:5173/** in your browser.

---

## Scripts

```bash
npm run dev         # Start Express API (:3001) and Vite client (:5173)
npm run typecheck   # Typecheck server and client
npm run build       # Build server and client production bundles
npm test            # Run all 50 API & validation tests
```

---

## Project Structure

```text
├── client/                 # React 19 + Vite + Tailwind CSS PWA
│   ├── public/             # manifest.webmanifest, icon.svg, sw.js
│   └── src/
│       ├── components/     # Modals, Drawers, Comboboxes, Co-pilot, Kitchen SVG
│       ├── lib/            # API client, offlineQueue, voiceEngine
│       ├── pages/          # CookNow, Pantry, MealPlan, Checklist, Prep
│       ├── utils/          # Shop labels & quick-commerce link helpers
│       └── workers/        # whisperWorker.ts (on-device Whisper ONNX)
├── server/                 # Express + SQLite API
│   └── src/
│       ├── db/             # schema.sql, database.ts, mappers.ts, seedData.ts, seed.ts
│       ├── routes/         # pantry, recipes, profile, mealPlan, checklist, prep, chat, settings
│       └── services/       # Matching, planner, shop sync, prep, chat & Gemini tools
├── tests/                  # v1.test.ts – v5.test.ts (50 tests)
├── architecture.md         # API contracts, DB schema & design notes
└── package.json            # npm workspaces root
```
