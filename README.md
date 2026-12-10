# OneStopMealPrep

**Indian & South Indian Kitchen Co-pilot · Weekly Meal Planner · Pantry & Shop Checklist · Household Tasks & Morning Digest · PWA**

OneStopMealPrep is a full-stack kitchen and household companion built around Indian and South Indian cooking workflows. Track your pantry stock, see what you can cook right now, plan your week with quick-cook days, organize shopping by local store type, coordinate household tasks with daily push reminders, and manage everything via chat or on-device voice.

---

## Features

- **Home Dashboard & Morning Digest (`Home`)**: Daily kitchen pulse showing today's planned meals, due/overdue household tasks (with member `@assignee` tags), batch meal prep, expiring `Use Soon` ingredients, and remaining shopping items—plus a 1-tap **Copy Morning Digest** (plain text or WhatsApp-ready).
- **Cook With What I Have (`Cook Now`)**: Ranks **108+ built-in Indian & South Indian recipes** (including quick/basic ingredient-only dishes) by live pantry match %, perishable urgency (`Use Soon`), meal type, cuisine, and cooking time (`≤ 20m`, `Basic`, `5m`). Supports **Add Recipe** (including paste-text recipe import), **Edit**, **Duplicate**, **Delete**, and **Bulk Upload (JSON)**.
- **Weekly Meal Planner (`Meal Plan`)**:
  - 6-step onboarding wizard (servings, cooking days, quick-cook days, priorities, interactive SVG kitchen appliances, dietary rules, dislikes, and cuisines).
  - Multi-dish slots, leftover carryover slots, slot locking, **Copy Day**, **Move / Swap Slots**, **Copy Menu for WhatsApp**, and direct **Cook Mode** launch.
  - Granular **Regenerate** options (by specific days, meal types, locked slots, and quick-cook days) with optimistic background syncing.
- **Kitchen Pantry (`Pantry`)**: Tracks ingredients across 5 categories with `Plenty` / `Low` / `Out` / `Use Soon` states, 1-tap `+ Shop` restock on low/out items, **Stock Masala Dabba (14 Staples)**, perishable age nudges (`3d+ old`), **Bulk Upload (JSON / CSV)**, and English + Tamil-in-English aliases.
- **Shop List Toolkit (`Shop`)**: Syncs missing/low meal plan items and low/out pantry items into customizable shop buckets (`Sabzi Mandi`, `Kirana`, `Dairy`, `Quick-Commerce`, or your own local store names), tracks grocery + household items, sorts by default / unchecked / A–Z / price, generates Blinkit/Zepto/Instamart/BigBasket links, copies a WhatsApp-ready list, and restocks bought groceries back to `Plenty`.
- **Tasks & Batch Meal Prep (`Tasks`)**:
  - **Household Tasks**: Create, edit, bulk-delete, and clear completed tasks with categories, recurrence (`One-time`, `Daily`, `Weekly`, `Monthly`), custom calendar date picker + quick-reschedule presets (`Today`, `Tomorrow`, `Weekend`), reminder time, and `@member` tagging + member filter pills.
  - **Batch Meal Prep**: Consolidates shared soaking, batter, gravy base, chutney, and chopping tasks across the remaining week's meal plan, with completion animations and 1-tap **Clear completed**.
- **Cook Mode**: Full-screen guided cooking with step-by-step instructions, multi-timer dock with gentle chime, live serving scaling, screen Wake Lock, and 1-tap restock to Shop.
- **Multi-Member Households & Auth**: Supabase-backed authentication (with local dev fallback), create/rename households, join an existing household during signup or via invite code, view members, and rotate invite codes.
- **6 Kitchen Themes & Tab-Specific Ambiance**: Switch between light and dark themes (*Warm Linen*, *Butter & Burgundy*, *Lime, Blush & Forest*, *Tangerine & Gallery*, *Espresso & Cardamom*, *Terracotta & Saffron*) with toggleable subtle tab-specific animations, plus an in-app **Tips & Shortcuts** guide.
- **AI & On-Device Voice Co-pilot**:
  - Works **100% offline** via a local intent & Tamil/English alias engine (`Offline Smart`), including single-slot and slot-to-slot meal plan swaps (e.g., `swap breakfast in monday to tuesday`), or upgrades to **Gemini** with a BYOK `GEMINI_API_KEY` (encrypted at rest with AES-256-GCM).
  - **Voice Input**: Supports **Whisper ONNX** (`onnx-community/whisper-small` in a Web Worker) and **Indian EN (Live)** `en-IN` speech recognition.
- **PWA, Offline Queue & Push Reminders**: Installable Progressive Web App with offline write queue + sync indicator, Web Push notifications (VAPID) for the 7:30 AM IST daily digest and 9:00 AM IST / timed task reminders, and desktop keyboard shortcuts (`1`–`6` to switch tabs, `/` to search, `N` for quick-add).

---

## Tech Stack

| Layer | Technologies |
|-------|-------------|
| **Client** | React 19, TypeScript, Vite, Tailwind CSS v4, `lucide-react`, `@huggingface/transformers` (Whisper ONNX Web Worker) |
| **Server** | Node.js 24 (`node:sqlite` `DatabaseSync` / Postgres via Supabase), Express, Zod, `web-push`, `@google/genai` |
| **Tests** | Node built-in `node:test` + `supertest` (73 integration & validation tests across 19 suites) |

---

## Getting Started

### Prerequisites
- **Node.js 24+** (uses built-in `node:sqlite`)
- **npm 10+**

### Installation & Local Run

```bash
# 1. Install workspace dependencies
npm install

# 2. (Optional) Configure environment variables in server/.env
# e.g. GEMINI_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY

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
npm test            # Run all 73 API & validation tests
```

---

## Project Structure

```text
├── client/                 # React 19 + Vite + Tailwind CSS PWA
│   ├── public/             # manifest.webmanifest, icon.svg, sw.js
│   └── src/
│       ├── components/     # Modals, Drawers, CalendarPopover, Co-pilot, Themes/Ambiance
│       ├── lib/            # API client, offlineQueue, smartText, supabase, theme
│       ├── pages/          # Dashboard, MealPlan, CookNow, Pantry, Checklist, Tasks
│       ├── utils/          # IST date helpers, shop labels, recipe parser, quick-commerce links
│       └── workers/        # whisperWorker.ts (on-device Whisper ONNX)
├── server/                 # Express + SQLite / Postgres API
│   └── src/
│       ├── db/             # schema.sql, database.ts, postgresClient.ts, seedData.ts, seed.ts
│       ├── middleware/     # auth, rate limiting, CORS
│       ├── routes/         # bootstrap, pantry, recipes, mealPlan, checklist, prep, tasks, reminders, households, chat, settings
│       └── services/       # Matching, planner, shop sync, prep, tasks, reminders, push, chat & Gemini tools
├── tests/                  # Integration & validation test suites (73 tests)
└── package.json            # npm workspaces root
```
