# Design Document — Expense & Budget Visualizer

## Overview

Expense & Budget Visualizer is a single-page web application (SPA) that runs entirely in the browser with no server, no build tool, and no external library. It is written in plain HTML, CSS, and Vanilla JavaScript, served as three static files:

- `index.html` — declarative HTML shell; contains all markup, modal overlays, and a single `<script>` tag at the bottom
- `css/style.css` — all visual styling; CSS Custom Properties drive dark/light theme switching
- `js/app.js` — all application logic in one flat, function-based script

Data persistence is handled exclusively by the browser's `localStorage` API. Charting uses the browser's `<canvas>` element via the Canvas 2D API — no third-party chart library is loaded.

---

## Architecture

### Runtime Model

The application initialises synchronously at page load time. The script tag at the bottom of `<body>` ensures the DOM is already parsed before any JavaScript runs. There is no module system, bundler, or import/export syntax.

Execution flow at startup:

```
Page load
  └─ DOMContentLoaded (implicit — script is last in <body>)
       ├─ loadData()        ← read localStorage into in-memory state
       ├─ loadTheme()       ← apply saved [data-theme] attribute to <html>
       ├─ initViewMonth()   ← set viewMonth = current calendar month
       ├─ populateCategorySelect()  ← fill <select> for expense category
       ├─ setType('expense')        ← initialise transaction type toggle
       └─ render()          ← paint all UI sections from in-memory state
```

Every user action either mutates in-memory state and then calls one or more render functions, or opens/closes a modal.

### Execution Model

There is a single **global mutable state object** managed as module-level `let` variables:

| Variable | Type | Purpose |
|---|---|---|
| `transactions` | `Array<Transaction>` | All stored transactions |
| `budget` | `number` | Monthly budget cap (0 = unset) |
| `categories` | `Array<Category>` | Ordered list of all categories |
| `limits` | `Record<string, number>` | Per-category spending limits |
| `currentType` | `'expense' \| 'income'` | Active type toggle in the form |
| `currentFilter` | `'all' \| 'expense' \| 'income'` | Active list filter |
| `currentSort` | `string` | Active sort key |
| `viewMonth` | `{ year: number, month: number }` | Month shown in summary card (0-indexed month) |
| `toastTimer` | `number \| null` | `setTimeout` handle for auto-hiding toast |

### Rendering Model

Rendering is **imperative and synchronous**: every state change immediately calls the relevant render function(s). There is no virtual DOM, reactive framework, or diffing. The master `render()` function calls all five sub-renders:

```
render()
  ├─ renderBalance()   — total saldo card
  ├─ renderSummary()   — monthly summary card
  ├─ renderChart()     — donut chart canvas
  ├─ renderBudget()    — budget progress bar
  └─ renderList()      — transaction list
```

Individual actions may call only the sub-renders they affect (e.g. `toggleTheme()` only calls `renderChart()` to redraw the canvas fill colour; `changeMonth()` only calls `renderSummary()`).

### Event Wiring

All event handlers are wired in one of two ways:

1. **Inline `onclick` attributes** in `index.html` — used for form buttons, modal buttons, and category/limit actions where the handler name is stable and simple.
2. **`addEventListener` calls** at the bottom of `app.js` — used for the theme toggle, month navigation arrows, Enter-key submission on inputs, and modal backdrop-click dismissal.

```mermaid
flowchart TD
  A[User Action] --> B{Handler Type}
  B -->|inline onclick| C[Named function in app.js]
  B -->|addEventListener| D[Anonymous / named listener in app.js]
  C --> E[Mutate State]
  D --> E
  E --> F[localStorage.setItem]
  E --> G[render sub-function]
  G --> H[DOM update / Canvas redraw]
```

---

## Components and Interfaces

The application has no component framework; "components" here refers to distinct logical units within `app.js` and their corresponding DOM regions.

### 1. Storage Layer

**Functions:** `loadData()`, `saveData()`, `saveCategories()`, `saveLimitsData()`

- `loadData()` reads all four localStorage keys (`ebv_transactions`, `ebv_budget`, `ebv_categories`, `ebv_limits`) inside individual `try/catch` blocks. On parse failure each key falls back to its default value (empty array, 0, default categories, empty object) so that no single corrupt key blocks the entire app.
- `saveData()`, `saveCategories()`, `saveLimitsData()` each call `JSON.stringify` and write to the appropriate key. Budget is written as a raw number string via `localStorage.setItem(BUDGET_KEY, budget)`.
- Theme persistence is handled separately in `loadTheme()` / `applyTheme()`.

### 2. Theme Manager

**Functions:** `loadTheme()`, `applyTheme(theme)`, `toggleTheme()`

- The `data-theme` attribute on `<html>` drives all CSS Custom Property overrides (light vs. dark palette).
- `applyTheme` both mutates the DOM attribute and persists to localStorage in one call.
- `toggleTheme` reads the current attribute, flips it, then calls `renderChart()` to repaint the canvas donut hole with the new `--card` colour.

### 3. Transaction Form

**Functions:** `addTransaction()`, `setType(type)`

- `setType` toggles the active CSS class on the two type buttons and shows/hides the category dropdown row.
- `addTransaction` reads the three form fields, runs validation (empty description, invalid/zero amount), assembles a `Transaction` object, prepends it to the `transactions` array, saves, calls `render()`, resets the form, and then fires the category-limit warning toast if needed.

### 4. Transaction List

**Functions:** `renderList()`, `getSortedFiltered()`, `deleteTransaction(id)`, `clearAll()`

- `getSortedFiltered` is a pure function that takes no arguments, reads `currentFilter` and `currentSort` from the outer scope, and returns a new sorted/filtered array derived from `transactions`.
- `renderList` computes per-category cumulative totals from `transactions` (all time, not filtered) to decide the `over-limit` CSS class; it then maps the filtered list to HTML strings and writes `innerHTML`.
- `deleteTransaction` splices by ID, saves, and calls `render()`.
- `clearAll` uses `window.confirm` for the destructive-action guard.

### 5. Donut Chart

**Functions:** `renderChart()`

- Aggregates expense transactions into a `{ categoryName → totalAmount }` map.
- Draws filled arc slices on a 180×180 (desktop: 220×220) `<canvas>` element using the Canvas 2D API.
- Draws a filled circle (the donut hole) using the current value of the `--card` CSS Custom Property so the hole blends with the card background in both themes.
- Writes the legend as HTML beneath the canvas.

### 6. Budget Progress Bar

**Functions:** `renderBudget()`, `openBudgetModal()`, `closeBudgetModal()`, `saveBudget()`

- Progress percentage is clamped to a maximum of 100% for the visual bar width, but the raw ratio is used to select the colour class (green < 70%, orange ≥ 70%, red ≥ 90%).
- When `budget === 0` the bar is hidden and a "Belum ada budget" text is shown.

### 7. Monthly Summary

**Functions:** `renderSummary()`, `initViewMonth()`, `changeMonth(delta)`

- `viewMonth` holds a `{ year, month }` object (month is 0-indexed to match `Date`).
- `changeMonth` handles year roll-over when navigating past December or January.
- Transactions are filtered by exact year+month match against the ISO date string.
- Top-3 expense categories are computed inline by building a category totals map and sorting it descending.

### 8. Category Manager

**Functions:** `openCategoryModal()`, `closeCategoryModal()`, `renderCatList()`, `addCustomCategory()`, `deleteCategory(idx)`, `populateCategorySelect()`

- Default categories have `custom: false` and cannot be deleted.
- Duplicate detection is case-insensitive (`toLowerCase()` comparison).
- The `<select>` is repopulated after every category change, and the previously selected value is restored if it still exists.

### 9. Category Limit Manager

**Functions:** `openLimitModal()`, `closeLimitModal()`, `renderLimitList()`, `saveLimits()`

- `saveLimits` reads all `<input data-cat>` elements inside the modal, builds a new `limits` object from non-zero positive values, saves, then calls `renderList()` to refresh highlights.
- The `over-limit` visual state is computed by `renderList` every time it runs, not cached.

### 10. Toast Notification

**Functions:** `showToast(msg)`

- Uses a single DOM element (`#toast`) shared by all notifications.
- A `clearTimeout` before each new `setTimeout` ensures the display timer is reset if a new toast fires while the old one is still visible.

### Helper Utilities

| Function | Purpose |
|---|---|
| `formatRp(n)` | Format absolute value as `"Rp " + toLocaleString('id-ID')` |
| `formatDate(iso)` | Format ISO string to `dd Mon yyyy` in Indonesian locale |
| `escHtml(s)` | Escape `&`, `<`, `>`, `"` before injecting into `innerHTML` |
| `getCategoryColor(name)` | Map category to a palette colour by its array index |
| `getCategoryIcon(name)` | Return the emoji for a category (default `📦` if not found) |

---

## Data Models

All data is persisted as JSON strings in `localStorage` under fixed keys.

### localStorage Keys

| Key | Value type | Description |
|---|---|---|
| `ebv_transactions` | `Transaction[]` (JSON array) | All user transactions |
| `ebv_budget` | `string` (numeric) | Monthly budget as a number string |
| `ebv_categories` | `Category[]` (JSON array) | All categories including custom ones |
| `ebv_limits` | `Record<string, number>` (JSON object) | Per-category limits keyed by category name |
| `ebv_theme` | `"light" \| "dark"` | User's chosen colour theme |

### Transaction

```typescript
interface Transaction {
  id:       number;   // Date.now() at creation — serves as both unique ID and timestamp
  desc:     string;   // User-supplied description (trimmed, max 255 chars in practice)
  amount:   number;   // Positive number; unit is Indonesian Rupiah
  type:     'expense' | 'income';
  category: string;   // Category name for expenses; literal "Pemasukan" for income
  date:     string;   // ISO 8601 date string (new Date().toISOString())
}
```

Constraints enforced at input time:
- `desc` must be non-empty after trimming
- `amount` must be > 0
- `id` is unique by construction (millisecond timestamp; collision risk is negligible for a single-user local app)

### Category

```typescript
interface Category {
  name:   string;   // Display name; unique case-insensitively across all categories
  emoji:  string;   // Emoji character(s) used as icon; defaults to "📌" for custom
  custom: boolean;  // false = default category (cannot be deleted); true = user-added
}
```

Default categories (8 entries, `custom: false`): Makanan 🍔, Transportasi 🚗, Belanja 🛍️, Hiburan 🎮, Kesehatan 💊, Tagihan 💡, Pendidikan 📚, Lainnya 📦.

### Limits

```typescript
type Limits = Record<string, number>;
// Key: category name (must match a Category.name exactly)
// Value: maximum cumulative spend in Rupiah for that category (> 0)
// Missing key = no limit set for that category
```

### Budget

Stored as a raw numeric string. In memory it is a `number` (0 = unset). There is no schema; the value is read with `parseFloat` and falls back to `0` on failure.

### Theme

A plain string `"light"` or `"dark"`. Defaults to `"light"` if missing or unreadable.

### In-Memory State Relationships

```mermaid
erDiagram
  TRANSACTION {
    number id
    string desc
    number amount
    string type
    string category
    string date
  }
  CATEGORY {
    string name
    string emoji
    boolean custom
  }
  LIMITS {
    string categoryName
    number maxAmount
  }
  TRANSACTION }o--|| CATEGORY : "category name (expense only)"
  LIMITS     }o--|| CATEGORY : "category name"
```

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Balance Invariant

*For any* list of transactions, the displayed balance SHALL equal the sum of all income amounts minus the sum of all expense amounts, regardless of transaction order or count.

**Validates: Requirements 3.5**

---

### Property 2: Transaction Persistence Round-Trip

*For any* valid transaction added to the app, serialising the transaction list to `localStorage` and then deserialising it SHALL produce an equivalent transaction list (same id, desc, amount, type, category, and date for every entry).

**Validates: Requirements 5.1, 5.2**

---

### Property 3: Whitespace and Empty Description Rejection

*For any* string composed entirely of whitespace (spaces, tabs, newlines) or the empty string, attempting to add it as a transaction description SHALL be rejected, and the transaction list SHALL remain unchanged.

**Validates: Requirements 1.4**

---

### Property 4: Non-Positive Amount Rejection

*For any* amount value that is zero, negative, or `NaN`, attempting to add a transaction with that amount SHALL be rejected, and the transaction list SHALL remain unchanged.

**Validates: Requirements 1.5**

---

### Property 5: Category Uniqueness

*For any* category name that already exists in the category list (compared case-insensitively), attempting to add it as a new custom category SHALL be rejected, leaving the category list unchanged.

**Validates: Requirements 6.3**

---

### Property 6: Sort Stability — Tie-Breaking

*For any* two transactions with equal sort-key values (same amount, same category name, or same timestamp), the relative order between them after sorting SHALL be the same as if sorted by `newest` (descending `id`).

**Validates: Requirements 8.2**

---

### Property 7: Budget Progress Percentage Clamping

*For any* total expense value and any positive budget value, the visual progress bar width percentage SHALL be clamped to the range [0, 100], even when `totalExpense > budget`.

**Validates: Requirements 10.3**

---

### Property 8: Budget Colour Threshold

*For any* expense total and budget where `ratio = expense / budget`:
- ratio < 0.70 → progress bar colour is green (`var(--income)`)
- 0.70 ≤ ratio < 0.90 → progress bar colour is orange (`#F97316`)
- ratio ≥ 0.90 → progress bar colour is red (`var(--expense)`)

**Validates: Requirements 10.3, 10.4, 10.5**

---

### Property 9: Category Limit Highlight Consistency

*For any* category with a configured limit, if the cumulative expense total for that category across all transactions exceeds the limit, then every expense transaction belonging to that category in the rendered list SHALL carry the `over-limit` CSS class; if the total does not exceed the limit, none of those transactions SHALL carry that class.

**Validates: Requirements 9.3**

---

### Property 10: Donut Chart Slice Proportions

*For any* non-empty set of expense transactions, the arc angle assigned to each category in the donut chart SHALL be proportional to that category's share of total expenses, and the sum of all arc angles SHALL equal 2π (a complete circle).

**Validates: Requirements 4.1, 4.3**

---

### Property 11: Monthly Summary Accuracy

*For any* chosen `{ year, month }`, the displayed income, expense, and balance figures SHALL exactly equal the sums computed by filtering `transactions` to those whose `date` falls within that calendar month.

**Validates: Requirements 7.1, 7.7**

---

### Property 12: Filter Completeness and Exclusivity

*For any* transaction list and selected filter (`all`, `expense`, or `income`), every transaction in the rendered list SHALL match the filter predicate, and every transaction that matches the predicate SHALL appear in the rendered list (no omissions).

**Validates: Requirements 8.3, 8.4**

---

### Property 13: Default Category Immutability

*For any* category with `custom: false`, no operation (delete, rename) SHALL be able to remove it from the category list; the list SHALL always contain all 8 default categories.

**Validates: Requirements 6.1, 6.8**

---

### Property 14: Toast Timer Reset

*For any* sequence of N toast-triggering actions fired within 2400 ms of each other, only one toast SHALL be visible at a time, the displayed text SHALL be the text of the most recent action, and the auto-hide timer SHALL be reset to 2400 ms from the most recent action.

**Validates: Requirements 13.3**

---

## Error Handling

### localStorage Failures

- **Parse error at load time**: Each of the four keys is wrapped in its own `try/catch`. A corrupt `ebv_transactions` falls back to `[]`; corrupt `ebv_categories` falls back to `DEFAULT_CATEGORIES`. The app remains fully functional with in-memory defaults.
- **Write error at runtime**: `saveData()`, `saveCategories()`, and `saveLimitsData()` are not currently wrapped in `try/catch`. A `QuotaExceededError` (localStorage full) would surface as an uncaught exception. Requirement 5.6 specifies that a toast error should be shown and in-memory state preserved — this is a known gap that would require wrapping writes in `try/catch` with a `showToast` call on failure.
- **Theme read failure**: `loadTheme` falls back to `'light'` via the `|| 'light'` default; no try/catch needed because `localStorage.getItem` returns `null` (not throws) for missing keys.

### Input Validation

All validation is performed in `addTransaction()`, `saveBudget()`, `addCustomCategory()`, and `saveLimits()` before any state mutation occurs. Validation errors are communicated exclusively via `showToast` — no inline form error messages are rendered. The function returns early on the first validation failure; no partial state is saved.

### Canvas Rendering

`renderChart()` exits early if there are no expense transactions, hiding the canvas and showing the empty-state message. The `getContext('2d')` call can return `null` in environments without canvas support; no guard is present, so a `TypeError` would be thrown — acceptable given the target browser matrix (Chrome 90+, Firefox 88+, Edge 90+, Safari 14+) where canvas is universally available.

### Concurrent Modification

There is no concurrent modification risk because all JavaScript runs on the browser's single UI thread, and there is no Web Worker or Service Worker.

---

## Testing Strategy

### Dual Testing Approach

Testing uses two complementary layers:

1. **Property-based tests** — verify universal correctness properties across many randomly generated inputs (minimum 100 iterations each). Each test maps to one of the Correctness Properties above.
2. **Example-based unit tests** — verify specific scenarios, edge cases, and integration points that are either too specific for property tests or involve UI/DOM side effects.

### Property-Based Testing Setup

**Library:** [fast-check](https://github.com/dubzzz/fast-check) — the leading JavaScript PBT library, well-suited for Vanilla JS without build tooling.

**Test runner:** [Vitest](https://vitest.dev/) (or Jest) — can run `app.js` logic with `jsdom` providing a mock DOM.

Since `app.js` is a flat script with no exports, the recommended approach is to extract pure functions into a testable module or to run tests against the functions exposed to the global scope in a `jsdom` environment.

**Minimum 100 iterations** per property test (fast-check default is 100; increase with `{ numRuns: 500 }` for critical properties).

**Tag format:** `// Feature: expense-budget-visualizer, Property N: <property text>`

### Property Test Plan

| Property | fast-check Arbitraries | What varies |
|---|---|---|
| P1 Balance Invariant | `fc.array(transactionArb)` | Transaction count, types, amounts |
| P2 Persistence Round-Trip | `fc.array(transactionArb)` | Full transaction list shape |
| P3 Whitespace Rejection | `fc.stringMatching(/^\s*$/)` | Whitespace-only strings |
| P4 Non-Positive Rejection | `fc.oneof(fc.constant(0), fc.integer({ max: -1 }), fc.constant(NaN))` | Invalid amount values |
| P5 Category Uniqueness | `fc.array(categoryNameArb)` | Category name case variations |
| P6 Sort Tie-Breaking | `fc.array(transactionArb)` | Transactions with equal sort keys |
| P7 Progress Clamping | `fc.float({ min: 0 }), fc.float({ min: 0.01 })` | Expense total, budget value |
| P8 Budget Colour Threshold | `fc.float({ min: 0 }), fc.float({ min: 0.01 })` | Ratio ranges |
| P9 Limit Highlight Consistency | `fc.array(expenseArb), fc.record(...)` | Category totals relative to limits |
| P10 Chart Slice Proportions | `fc.array(expenseArb, { minLength: 1 })` | Expense distribution by category |
| P11 Monthly Summary Accuracy | `fc.array(transactionArb), monthArb` | Transaction dates, chosen month |
| P12 Filter Completeness | `fc.array(transactionArb), filterArb` | Filter type, transaction mix |
| P13 Default Category Immutability | `fc.array(customCategoryArb)` | Custom categories added/removed |
| P14 Toast Timer Reset | `fc.array(fc.string(), { minLength: 1 })` | Rapid toast sequences |

### Example-Based Unit Tests

Focus on:
- **Specific validation messages**: correct toast text for each error condition
- **Category modal interactions**: add/delete flow, cancel path
- **Budget modal**: save with valid input, save with zero/negative input
- **`clearAll` guard**: confirm → all deleted; cancel → nothing deleted
- **`changeMonth` year wrap**: navigate from January → December (year−1) and December → January (year+1)
- **Theme toggle**: `data-theme` attribute flip, localStorage write, icon change
- **`formatRp`**: specific values including 0, negative (handled via `Math.abs`), millions

### Integration / Smoke Tests

- **localStorage round-trip**: add transactions in one "session", clear in-memory state, re-`loadData()`, assert state matches saved data — validates Requirement 5.2 end-to-end.
- **Page load with corrupt data**: write a malformed JSON string to `ebv_transactions`, call `loadData()`, assert `transactions === []` and a toast is shown (if requirement 5.5 is fully implemented).
- **Offline operation**: all core operations are synchronous and localStorage-based, so no network smoke test is needed.
