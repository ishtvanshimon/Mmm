# MMM — Meal Management Mouse

**Your little kitchen companion** — a mobile-first household kitchen management Progressive Web App (PWA) built with React, TypeScript, Tailwind CSS, and Firebase Firestore.

MMM helps paired household smartphones stay in sync across kitchen inventory batches, expiration dates, shared recipes, shopping lists, and Monday–Sunday meal planning using deterministic calculations and explicit confirmation workflows.

---

## Visual Identity & UX Principles

- **Palette**: Deep Forest Green (`#173D30`), Deep Pine Ink (`#102B23`), Warm Cream (`#F5F0E6`), Soft Ivory (`#FFFDF7`), Muted Sage (`#A5B6A1`), Subtle Gold (`#C6A46A`), and Terracotta Alerts (`#C47C62`).
- **Typography**: Fraunces (headings), Plus Jakarta Sans (UI & body), and JetBrains Mono (codes & tabular metrics).
- **Mobile-First Usability**: Responsive Android-friendly layout with bottom navigation, `>= 44px` touch targets, offline banner detection, and installable PWA support (`vite-plugin-pwa`).
- **Confirmation-First Design**: Inventory is never silently deleted or deducted—every destructive deletion, cooking deduction, purchase restock, multi-use staple decision, and household change requires explicit user confirmation.

---

## Mobile App Showcase

Captured on mobile viewport (`412x915`) showing the core workflows:

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/01-onboarding.png" alt="Onboarding and household pairing" width="240" /><br />
      <strong>Onboarding & Household Pairing</strong><br />
      <sub>Create a household or pair an additional smartphone via single-use invite code.</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/02-home-dashboard.png" alt="Home dashboard overview" width="240" /><br />
      <strong>Home Dashboard</strong><br />
      <sub>Time-aware greeting, quick actions, paired device count, and live stock overview.</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/03-inventory.png" alt="Kitchen inventory and expiration tracking" width="240" /><br />
      <strong>Kitchen Inventory & Expirations</strong><br />
      <sub>Batch-level tracking, <code>With Expiry</code> filter, <code>Delete Empty With Expiry</code> cleanup, and quick steppers.</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/04-recipes.png" alt="Household cookbook with live readiness" width="240" /><br />
      <strong>Household Cookbook</strong><br />
      <sub>Live stock readiness badges, category/readiness filters, and one-tap cooking or duplication.</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/05-recipe-detail.png" alt="Recipe detail with serving scaling and multi-use reminder" width="240" /><br />
      <strong>Recipe Detail & Multi-Use Checks</strong><br />
      <sub>Proportional serving scaling, FEFO cooking deductions, and long-term staple availability reminders.</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/06-shopping-list.png" alt="Shared shopping list" width="240" /><br />
      <strong>Shared Shopping List</strong><br />
      <sub>Real-time synced list with recipe missing-ingredient generation, multi-use tags, and checkout-to-inventory.</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/07-meal-plan.png" alt="Weekly meal planner Monday through Sunday" width="240" /><br />
      <strong>Weekly Meal Planner</strong><br />
      <sub>Monday–Sunday Lunch & Dinner slots with cumulative stock checks and weekly shopping generation.</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/08-settings.png" alt="Household and device settings" width="240" /><br />
      <strong>Device Pairing & Settings</strong><br />
      <sub>Expiring single-use invite generation, paired devices list, household switching, and logout.</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/09-barcode-lookup.png" alt="Barcode scan and Open Food Facts product match" width="240" /><br />
      <strong>Barcode Scan & Product Lookup</strong><br />
      <sub>Live camera scanning or manual EAN/UPC entry matched via Open Food Facts and household barcode memory.</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/10-barcode-confirm.png" alt="Confirm scanned batch prefilled form" width="240" /><br />
      <strong>Confirmation-First Prefill</strong><br />
      <sub>Review parsed quantity, unit, storage, category, brand, and optional expiry date before saving.</sub>
    </td>
  </tr>
</table>

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`), Lucide Icons
- **Barcode Scanning & Lookup**: Native `BarcodeDetector` API with `@zxing/browser` cross-browser fallback + Open Food Facts API v2
- **PWA**: `vite-plugin-pwa` with Workbox runtime caching and standalone manifest
- **Backend & Sync**: Firebase Authentication (Anonymous device auth) + Cloud Firestore (named database configured via Firebase config, real-time `onSnapshot` listeners, atomic `runTransaction` & `writeBatch`)
- **Validation & Testing**: Vitest, TypeScript (`tsc --noEmit`), ESLint + `@firebase/eslint-plugin-security-rules`

---

## Project Phases

| Phase | Module | Status | Key Capabilities |
| :--- | :--- | :--- | :--- |
| **Phase 1** | Household Workspace, Pairing & Security | Completed | Anonymous device auth, create/join household via expiring single-use invite codes (`MMM-XXXX-XXXX-XXXX`), real-time sync across paired phones, device labels, household switching & logout, hardened `firestore.rules`. |
| **Phase 2** | Kitchen Inventory & Expiration Tracking | Completed | Batch-level inventory tracking, optional expiration dates, expiration breakdown (`Expired`, `Today`, `Within 3d`, `Within 7d`, `With Expiry`, `No Date`, `Low Stock`), `+ / -` quantity adjustments, zero-stock confirmation, and `Delete Empty With Expiry` cleanup. |
| **Phase 3** | Household Cookbook & FEFO Cooking | Completed | Shared recipe CRUD & duplication, proportional serving scaling, live ingredient stock checks, `CookRecipeModal` previewing FEFO (First Expired, First Out) batch deductions, and idempotent `CookingTransaction` records. |
| **Phase 4** | Shared Shopping List & Multi-Use Staples | Completed | Real-time shared list, auto-calculation of missing ingredients from recipes & low-stock items, exact unit-family aggregation, confirmed grocery checkout (`ConfirmPurchaseModal` + `PurchaseTransaction`) creating inventory batches, and **long-term / multiple-use (`isMultiUse`)** availability checks. |
| **Phase 5** | Weekly Meal Planner | Completed | Monday–Sunday **Lunch** & **Dinner** slots, linked recipes or custom meals, serving adjustments, cumulative chronological FEFO stock readiness across the week, copy previous week, clear week, confirmed cooking links, and one-tap weekly shopping list generation. |
| **Phase 6** | Barcode Scanning & Product Lookup | Completed | Android mobile-first camera barcode scanner (native `BarcodeDetector` + `@zxing/browser` fallback), flashlight & camera switch controls, manual EAN/UPC entry fallback, Open Food Facts API v2 lookup with deterministic quantity/category mapping, household barcode memory, and confirmation-first prefill into `InventoryFormModal`. |
| **Phase 7** | Smart Expiration-Priority Suggestions & Polish | Completed | Deterministic expiration-priority recipe ranking (`Today > Within 3d > Within 7d`, excluding already-expired batches), live **Smart Recipe Suggestions** cards on Home with deep-linking to `RecipeDetailView`, **Sort: Smart** & **Uses Expiring** filter in Recipes, waste-prevention callouts, and dead-code/keyboard polish. |
| **QA Pass** | End-to-End Mobile QA & Hardening | Completed | Full static, security, and live mobile (`412x915`) end-to-end verification across all workflows; hardened recipe `https://` image URL validation, household-scoped invitation filtering, live-snapshot modal/idempotency stability, barcode lookup race guards, Meal Plan offline/error handling, 0-qty stepper guards, and `Escape`-key modal dismissal. |

---

## Notable Changes & Iterations

During iterative development across Phases 1–7, the following user-driven improvements and fixes were implemented:

1. **Streamlined Inventory Entry & Filtering (Phase 2 Refinement)**:
   - Simplified the **Add Ingredient** workflow by removing unnecessary Storage Location, Category, Purchase Date, and Notes fields from quick-add friction.
   - Removed redundant Category dropdowns and Storage Location filter bars (`All / Fridge / Freezer / Pantry`) from the **Inventory** view to keep mobile browsing focused.
   - Added a **`With Expiry`** view filter and **`Delete Empty With Expiry`** bulk cleanup button that strictly removes items with both an expiration date and `0` remaining quantity/weight, while leaving undated `0`-quantity staples and non-zero dated batches untouched.

2. **Household Logout, Switching & Invite Redemption Fixes (Phase 1/2 Refinement)**:
   - Added **Switch Household** and **Log Out / Leave Household** controls inside **Settings**, including atomic Firestore rules supporting sole-owner cleanup and multi-member ownership transfer.
   - Resolved permission errors during **Join Existing Household** (`invitationTokens/{tokenId}`) by synchronizing atomic `getAfter`/`existsAfter` checks across `invitationTokens`, `households/{householdId}/members`, and `households/{householdId}`.

3. **Long-Term / Multiple-Use Ingredients (`isMultiUse`) (Phase 3/4 Refinement)**:
   - Added an **`isMultiUse`** toggle on inventory items, recipe ingredients, and shopping items for long-term staples (e.g., spices, herbs, cooking oil, tomato paste) that are not consumed whole in a single recipe.
   - Instead of silently deducting or auto-buying multi-use items, MMM surfaces explicit kitchen availability reminders (`MultiUseCheckModal` and Step 3 of `GenerateShoppingModal`) letting users confirm **Still available** (deletes matching entries from the shopping list) or **Not available** (adds them to the shopping list).

4. **Weekly Meal Planner & Duplicate Recipe Summing (Phase 5)**:
   - Built `MealPlanView` and `MealPlanSlotModal` backed by `/households/{householdId}/mealPlans/{slotId}` with deterministic slot IDs (`mp_<weekStartDate>_<dayOfWeek>_<mealType>`).
   - Updated `GenerateShoppingModal` so multiple weekly slots referencing the same recipe sum their planned servings cleanly instead of overwriting one another.

5. **Camera Barcode Scanning & Open Food Facts Lookup (Phase 6)**:
   - Built `BarcodeScannerModal` using hardware-accelerated native `BarcodeDetector` on Android Chrome with `@zxing/browser` fallback for cross-browser camera decoding, plus a **Manual Entry** mode for desktop or damaged labels.
   - Added deterministic product parsing (`src/lib/barcodeLogic.ts`) and Open Food Facts API v2 lookup (`src/services/openFoodFactsService.ts`) with session caching, timeout handling, household barcode memory, strict `https://` image sanitization, and explicit user confirmation in `InventoryFormModal` before saving.

6. **Smart Expiration-Priority Recipe Recommendations & Final Polish (Phase 7)**:
   - Implemented deterministic expiration-priority recipe scoring (`src/lib/recommendationLogic.ts`) that ranks meals rescuing safe, soon-to-expire stock (`today`, `1–3 days`, `4–7 days`) alongside real-time ingredient coverage while excluding already-expired batches from rescue bonuses.
   - Upgraded the **Home** dashboard's Smart Recipe Suggestions section with top actionable recipe cards linking directly into `RecipeDetailView`, added **Sort: Smart** and **Uses Expiring** filtering to **Recipes**, added waste-prevention callouts inside recipe detail views, added `Escape`-key modal close support to the scanner, and removed obsolete Phase 1 placeholder views.

7. **End-to-End QA Audit, Edge-Case Fixes & Hardening**:
   - **Security & Input Validation**: Hardened `validateRecipeInput` to strictly require valid `https://` URLs for optional recipe images (blocking `javascript:`, `data:`, `http://`, and malformed URLs) matching inventory URL validation.
   - **Household Isolation & Invite UX**: Scoped `HouseholdContext` invitations strictly to the active `household.id` so invites created in a previous household never appear after logging out or switching, cleared stale household references before ending logout/switch transitions to eliminate transient `permission-denied` listener races, reset workspace navigation state back to **Home** when changing households, and added offline guards, busy state, and error/success feedback to invitation revocation in **Settings**.
   - **Real-Time Sync & Idempotency Stability**: Stabilized session initialization in `CookRecipeModal`, `ConfirmPurchaseModal`, `MultiUseCheckModal`, and `GenerateShoppingModal` so background Firestore snapshot updates from a paired phone never reset in-progress user selections or regenerate transaction `idempotencyKey` values mid-session.
   - **Async Race & Offline Safety**: Added request-ID cancellation guards in `BarcodeScannerModal` so closing or restarting a scan ignores stale Open Food Facts responses; added `try/catch` error banners and `!isOnline` guards across all mutating actions in `MealPlanView`.
   - **Ranking Consistency & Accessibility**: Aligned **Recipes → Sort: Smart** total-time (`preparationTime + cookingTime`) tie-breaking with **Home → Smart Recipe Suggestions**, disabled the `-` quantity stepper when a batch is already at `0`, and added a shared `useEscapeKey` hook across confirmation dialogs and modals.

---

## Architecture Overview

```text
├── firebase-applet-config.example.json  # Template Firebase web config (copy to firebase-applet-config.json)
├── firebase-blueprint.json      # Canonical Firestore entity schemas & collection paths
├── firestore.rules              # Hardened default-deny household security rules
├── security_spec.md             # Security invariants & adversarial payload specification
├── eslint.config.js             # ESLint config with @firebase/eslint-plugin-security-rules
├── vite.config.ts               # Vite + Tailwind v4 + PWA manifest & Workbox config
└── src/
    ├── App.tsx                  # Workspace shell, providers, and tab routing
    ├── types/                   # Domain models (household, inventory, barcode, recipe, recommendation, shopping, mealPlan)
    ├── lib/                     # Pure deterministic logic & Firebase initialization
    │   ├── firebase.ts
    │   ├── firestoreErrors.ts
    │   ├── householdValidation.ts
    │   ├── inventoryLogic.ts
    │   ├── barcodeLogic.ts
    │   ├── recipeLogic.ts
    │   ├── recommendationLogic.ts
    │   ├── shoppingLogic.ts
    │   └── mealPlanLogic.ts
    ├── services/                # Firestore subscriptions, transactions, & write batches
    ├── hooks/                   # Shared hooks (online status, PWA install, Escape-key modal dismissal)
    ├── context/                 # React Context providers syncing Firestore state
    ├── components/              # Reusable modals, nav bars, dialogs, & mascot
    ├── features/                # Screen views (Home, Inventory, Recipes, Shopping, MealPlan, Settings)
    └── __tests__/               # Vitest unit & rules-invariant test suites
```

---

## Developer Notes

- **Deterministic Domain Logic**: All calculations—unit conversions (`g ↔ kg`, `ml ↔ L`, `tsp ↔ tbsp`), FEFO batch sorting, stock availability, shopping aggregation, and cumulative weekly meal readiness—live in pure TypeScript functions (`src/lib/*Logic.ts`) without AI/LLM reliance. Incompatible unit families (e.g., `g` vs `cup`) are never guessed or silently converted.
- **Idempotent Transactions**:
  - **Cooking**: `confirmRecipeCooking` writes an immutable `cookingTransactions/{cook_...}` document inside the same Firestore `runTransaction` that deducts inventory batches, clamping remaining quantities at `>= 0`.
  - **Purchasing**: `confirmShoppingPurchase` atomically creates an inventory batch, marks the shopping item `purchased`, and records `purchaseTransactions/{pur_...}` to prevent duplicate stock additions.
  - **Meal Slots**: Deterministic slot IDs (`mp_<weekStartDate>_<dayOfWeek>_<mealType>`) paired with `runTransaction` ensure concurrent edits from paired phones never create duplicate slots for the same day/meal.
- **Timezone-Safe Calendar Math**: Expiration dates and weekly Monday–Sunday ranges operate on `YYYY-MM-DD` strings and `Date.UTC` arithmetic (`diffCalendarDays`, `getMondayOfWeekIso`, `getWeekDates`) to prevent local DST or UTC offset bugs.
- **Schema & Rules Synchronicity**: `firebase-blueprint.json`, `firestore.rules`, and frontend validators share strict field allowlists (`hasOnly`), length caps, regex patterns, and server timestamp checks (`request.time`). Every household subcollection enforces `isHouseholdMember(householdId)` and filters list queries by `where('householdId', '==', householdId)`.
- **Barcode Privacy & Input Hardening**: Open Food Facts API v2 lookups require no API keys or secrets. External product image URLs are strictly validated to `https://` (`<= 500` chars) and rendered with `referrerPolicy="no-referrer"`, camera tracks are stopped immediately upon capture or modal close, and scanned items are never auto-saved without explicit user confirmation.
- **Security Note**: Always review and audit `firestore.rules` for your specific deployment requirements before sharing an instance broadly.

---

## Testing & Verification

Automated tests and static checks are run via Vitest, ESLint, and TypeScript:

| Test File | Coverage | Tests |
| :--- | :--- | :--- |
| `src/__tests__/householdValidation.test.ts` | Household names, device labels, invite code formatting & time greetings | 8 |
| `src/__tests__/inventoryLogic.test.ts` | Batch validation, expiration statuses, FEFO sorting, empty dated cleanup, `isMultiUse` | 10 |
| `src/__tests__/recipeLogic.test.ts` | Recipe validation (`https://` URLs), serving scaling, exact unit conversions, FEFO deduction planning, smart sort tie-breaking | 11 |
| `src/__tests__/shoppingLogic.test.ts` | Shopping aggregation, incompatible units, low-stock needs, `isMultiUse` confirmation actions | 8 |
| `src/__tests__/mealPlanLogic.test.ts` | Monday week bounds, slot validation, cumulative weekly FEFO readiness, repeated recipes | 5 |
| `src/__tests__/barcodeLogic.test.ts` | Barcode validation, quantity/multipack parsing, Open Food Facts mapping, HTTPS sanitization, household match | 8 |
| `src/__tests__/recommendationLogic.test.ts` | Expiration-priority ranking, food-safety expired exclusion, duplicate-row deduplication, smart sort/filter | 6 |
| `src/__tests__/securityRules.test.ts` | Default-deny gate, token locking, household member scoping, blueprint path alignment | 11 |
| **Total** | **All 8 test suites** | **67** |

### Final End-to-End Feature Verification (`412x915` Mobile Viewport)

All core workflows were verified end-to-end against live Cloud Firestore and Open Food Facts across two simultaneous mobile browser sessions (`0` console errors, `0` warnings, `0` horizontal overflow):

| Feature Area | Verified Workflows | Result |
| :--- | :--- | :--- |
| **Household & Two-Device Sync** | Create household, generate single-use `MMM-XXXX-XXXX-XXXX` invite, verify & join from a second device, live real-time push across both devices without reload, single-use invite reuse rejection, household/device rename, owner logout with automatic ownership transfer, and clean sole-member logout | Passed |
| **Inventory & Expirations** | Add/edit/move storage batches, expiration urgency statuses (`Today`, `Within 3d`, `Within 7d`, `With Expiry`, `No Date`), quick quantity steppers, `Keep at 0` with disabled `-` button, `Delete Empty With Expiry` bulk cleanup, and `isMultiUse` staple tagging | Passed |
| **Barcode Scan & Lookup** | Graceful camera fallback, manual EAN/UPC entry, Open Food Facts API v2 lookup (`Barilla Spaghetti Nº5`), confirmation-first prefill into `InventoryFormModal`, barcode search, and household barcode memory detection on rescan | Passed |
| **Recipes & FEFO Cooking** | Create/edit/duplicate/delete recipes, strict `https://` image URL validation, proportional serving scaling & reset, `Check Multi-Use` kitchen reminders, `Add Missing to List`, and atomic idempotent FEFO inventory deduction | Passed |
| **Smart Recommendations** | Deterministic expiration-priority ranking on Home (`Today > Within 3d > Within 7d`, excluding expired batches), deep-link into `RecipeDetailView`, waste-prevention callouts, and aligned **Sort: Smart** & **Uses Expiring** filters | Passed |
| **Shared Shopping List** | Auto-inferred categories, recipe missing-ingredient generation, `Confirm Purchase` atomic checkout creating inventory batches, `Purchased` history with **Restore to To Buy**, and item deletion | Passed |
| **Weekly Meal Planner** | Monday–Sunday Lunch & Dinner scheduling (linked recipes & custom meals), serving adjustments, direct cooking + `Reset Cooked`, `Copy Previous Week`, `Clear Week`, and weekly shopping generation | Passed |

### Verification Scope Notes
- Unit tests (`67/67`) verify pure domain logic and static invariants in `firestore.rules` and `firebase-blueprint.json`.
- `npm run lint:rules` runs `@firebase/eslint-plugin-security-rules` against `firestore.rules`.
- Real-time two-device pairing, live sync, ownership transfer, and all end-to-end feature flows have been verified in live mobile browser sessions against Firebase Firestore. Automated CI Firestore Emulator tests are not yet configured; re-verify multi-device flows after any future `firestore.rules` changes.

---

## Getting Started

### Prerequisites
- Node.js 20+
- npm (or bun)
- A provisioned Firebase project with Cloud Firestore and Anonymous Authentication enabled.

### Local Setup

1. Copy the template config and fill in your Firebase project details (this file is gitignored):
   ```bash
   cp firebase-applet-config.example.json firebase-applet-config.json
   ```
2. Deploy `firestore.rules` to your Firebase project and enable **Anonymous** sign-in under **Authentication → Sign-in method**.
3. Install dependencies and start the app:

```bash
# Install dependencies
npm install

# Start development server on port 3000
npm run dev

# Run all unit & rule-invariant tests
npm test

# Lint Firestore security rules
npm run lint:rules

# Type-check TypeScript
npm run lint

# Build production PWA bundle
npm run build
```

### Public Demo & Security Hardening

If you fork this repository or publish a private copy to a public portfolio while keeping a live demo active:

1. **Keep Local Configs & Internal Artifacts Out of Git History**:
   - Ensure `firebase-applet-config.json`, `.env*` (except `.env.example`), `.aistudio/`, and `public/assets/aistudio/` remain listed in `.gitignore`, and use `firebase-applet-config.example.json` as the tracked template.
   - If `firebase-applet-config.json` was ever committed in an earlier commit while the repository was private, scrub it from Git history (e.g., via `git filter-repo --path firebase-applet-config.json --invert-paths` or an orphan squash commit) and force-push before switching visibility from **Private** to **Public**.
2. **Restrict the Browser Firebase API Key (Google Cloud Console)**:
   - Open **APIs & Services → Credentials**, select your Browser API key, set **Application restrictions** to **Websites**, and allowlist only your live demo origin(s) and `http://localhost:3000/*`.
   - Set **API restrictions** to **Restrict key** and allow only **Identity Toolkit API** (Firebase Authentication) and **Cloud Firestore API** (plus **Token Service API** if required).
3. **Configure Authorized Domains & Budget Alerts**:
   - In **Firebase Console → Authentication → Settings → Authorized domains**, verify only your live demo hostname(s) and `localhost` are listed.
   - In **Google Cloud Console → Billing → Budgets & alerts**, create a low-threshold monthly budget alert for free-tier peace of mind.
4. **Verify Security Rules & Environment Variables**:
   - Firebase web configs are designed for public client bundles; actual data protection relies on `firestore.rules` (which deny access by default and scope all reads/writes to household members). Always audit `firestore.rules` for your deployment requirements before sharing broadly.
   - See `.env.example` for optional environment variables (`APP_URL` and server-side `GEMINI_API_KEY` if integrating future server-side capabilities). Client code never stores secrets or private keys.
