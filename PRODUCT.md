# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

TypeScript full-stack responsive PWA: React + Vite + Tailwind CSS in `/client`, Node.js (v24) + Express + `node:sqlite` + `@google/genai` in `/server`, and `node:test` + `supertest` in `/tests`. Zero-login local SQLite persistence with `.env` or in-app `GEMINI_API_KEY` configuration and an offline deterministic NLP fallback.

## Users

Everyday Indian home cooks, solo cooks, couples, and families shopping across India (Sabzi Mandi, local Kirana stores, Dairy booths, and Quick-Commerce apps like Blinkit, Zepto, Swiggy Instamart, and BigBasket). Used in two distinct physical contexts: on desktop/tablet in the kitchen while planning meals or cooking, and one-handed on mobile while standing at a sabzi stall or browsing quick-commerce.

## Product Purpose

**OneStopMealPrep** unifies grocery inventory tracking, an Indian-shop-aware restock checklist, a Reel-style guided weekly meal-plan wizard, Indian batch meal-prep suggestions, step-by-step Cook Mode recipes, and a persistent AI Chat co-pilot into one synchronized kitchen workspace.

## Positioning

Unlike generic Western meal planners, OneStopMealPrep models real Indian kitchen workflows: practical *andaza* stock levels (`Plenty`, `Running Low`, `Out`), Masala Dabba staple presets, Indian appliances (`Gas Stove`, `Pressure Cooker`, `Kadai / Tawa`, `Mixie`, `Air Fryer`, `Microwave / OTG`), regional & dietary rules (`Veg`, `Eggetarian`, `Non-Veg`, `Vegan`, `Jain`, `High-Protein Veg`), Indian batch prep (bhuna masala bases, dal/chole soaking, batter fermentation, chutneys), and shop-bucketed checklists with INR estimates, standard Indian pack sizes, Blinkit/Zepto/BigBasket search links, and WhatsApp sharing.

## Operating Context

- **Dual-Flow Entry:** Users either start from *"What can I cook right now?"* based on existing pantry/fridge stock, or run the 6-step guided onboarding/weekly planner wizard with an interactive illustrated Indian kitchen appliance selector.
- **Co-pilot + Suggestive UI:** Interactive visual controls (tap chips, status pills, SVG appliance picker, drag/swap meal grid) sit alongside a persistent AI Chat co-pilot that directly executes pantry, checklist, and meal-plan mutations.
- **Shopping Context:** Checklist groups items into `Sabzi Mandi`, `Kirana`, `Dairy`, and `Quick-Commerce` with realistic pack labels (`200g Paneer`, `500ml Dahi`, `1 bunch Dhania`, `1kg Atta`).

## Capabilities and Constraints

- Practical pantry tracking (`Plenty` / `Running Low` / `Out`) + optional pack/approx quantity + perishable `Use Soon` freshness nudges.
- 32+ curated Pan-Indian recipes (North, South, West, East, Indo-Chinese) with serving scaler (1–6), `Household (katori/tsp)` vs `Metric (g/ml)` unit toggle, inline Indian swap tips, and multi-timer Cook Mode.
- Local SQLite persistence (`rasoiflow.db` / `onestopmealprep.db`) with zero login friction.
- Gemini API (`gemini-4-hydrogen` via `@google/genai` Interactions API + function calling) when an API key is configured, seamlessly backed by an offline deterministic Indian NLP parser when offline or unconfigured.
- No fabricated customer testimonials, store-inventory guarantees, or live checkout claims; quick-commerce links open pre-filled store search URLs and INR prices are clearly marked as approximate estimates.

## Brand Commitments

- **Name:** `OneStopMealPrep`
- **Visual Direction (User-Confirmed):** Fresh Modern Kitchen aesthetic — warm cream/linen canvas (`#FAF7F2`), soft warm rail (`#F2ECE1`), crisp charcoal off-black ink (`#1C1A17`), turmeric-lime / curry-leaf accent (`#4D7C0F` / `#65A30D`), interactive illustrated Indian kitchen SVG picker, and crisp pill-chip wizard inspired by `@yvesmeals`.
- **Craft Disciplines:** Impeccable (`Operate` mode) + Taste Skill (`DESIGN_VARIANCE: 6`, `MOTION_INTENSITY: 5`, `VISUAL_DENSITY: 6`, <80% accent saturation, zero `#000000`, zero eyebrow-label stacks, zero nested cards-inside-cards, `lucide-react` consistent stroke icons, `Geist` + `Bricolage Grotesque` + `JetBrains Mono` typography).

## Product Principles

1. **Both Interfaces Act on One Truth:** Tapping a chip in the suggestive UI and typing in the AI Chat mutate the exact same SQLite state immediately.
2. **Andaza Over Friction:** Never force gram-by-gram kitchen bookkeeping; make `Plenty / Low / Out` updates effortless.
3. **Shop-Floor Ready:** The checklist must work one-handed in a noisy sabzi mandi and offline via PWA caching.
4. **Cook With Clarity:** Cook Mode removes chrome, enlarges active steps, and puts concurrent Indian cooking timers within thumb reach.

## Accessibility & Inclusion

- WCAG AA contrast (≥4.5:1 body text, ≥3:1 large text), visible keyboard focus rings, `tabular-nums` for quantities/INR/timers, and ≥44px touch targets on mobile shopping/cooking views.
