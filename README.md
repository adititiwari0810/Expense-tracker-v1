# Expense Tracker (TypeScript)

A production-grade personal finance tool for recording and reviewing expenses.  
Built with correctness-first principles: **idempotent writes**, **integer-cent money**, **strict TypeScript**, and **retry-safe API design**.

---

## Why TypeScript?

| Concern | JavaScript (v1) | TypeScript (v2) |
|---------|-----------------|-----------------|
| Money safety | Runtime-only integer checks | Branded `Cents` type — compiler prevents float assignment |
| API contracts | Implicit, documented in comments | Explicit interfaces (`CreateExpenseRequest`, `ListExpensesResponse`) |
| Validation | Returns generic object | Discriminated union (`ValidationResult`) — compiler forces exhaustive checks |
| Error handling | Generic `Error` | Typed `AppError` hierarchy with `statusCode` and `fields` |
| Categories | String array | Literal union type (`ExpenseCategory`) — typos caught at compile time |
| Null safety | Manual checks | `strict: true` — compiler enforces null/undefined handling |

The migration was intentional and scoped: same architecture, same API, same behavior — but now with compile-time guarantees that prevent entire classes of bugs.

---

## System Architecture

```
┌─────────────────────────────────────────────────────┐
│                  Client (React + Vite)              │
│  ┌──────────┐ ┌────────────┐ ┌───────────────────┐  │
│  │  Form    │ │  List +    │ │  Filter + Total   │  │
│  │  (UUID)  │ │  Table     │ │  (SQL SUM)        │  │
│  └────┬─────┘ └─────┬──────┘ └────────┬──────────┘  │
│       │             │                 │              │
│  ┌────▼─────────────▼─────────────────▼──────────┐  │
│  │  API Client  (exponential backoff, 3 retries) │  │
│  └───────────────────┬───────────────────────────┘  │
└──────────────────────┼──────────────────────────────┘
                       │  HTTP (JSON)
┌──────────────────────┼──────────────────────────────┐
│              Server (Express + TypeScript)           │
│  ┌───────────────────▼───────────────────────────┐  │
│  │  Routes  →  Service  →  Model  →  SQLite DB   │  │
│  │                                               │  │
│  │  Idempotency enforced at DB level via UNIQUE  │  │
│  │  constraint on idempotency_key column.        │  │
│  └───────────────────────────────────────────────┘  │
│  Static file server (serves React build in prod)    │
└─────────────────────────────────────────────────────┘
```

**Monorepo layout:**

```
expense-tracker/
├── backend/                # Express API + SQLite (TypeScript)
│   ├── src/
│   │   ├── index.ts        # Entry point, middleware, static serving
│   │   ├── types/          # Domain types (Expense, Cents) + API contracts
│   │   ├── db/             # Database init, migrations, WAL mode
│   │   ├── models/         # Data access (typed prepared statements)
│   │   ├── services/       # Business logic (idempotency flow)
│   │   ├── routes/         # HTTP handlers (typed Request/Response)
│   │   ├── utils/          # Validation, logger, typed error classes
│   │   └── tests/          # Unit + integration tests (node:test + tsx)
│   ├── tsconfig.json       # Strict TypeScript configuration
│   └── dist/               # Compiled JS output (gitignored)
├── frontend/               # React + Vite (JSX)
│   └── src/
│       ├── components/     # ExpenseForm, ExpenseList, FilterBar
│       ├── hooks/          # useExpenses (state management)
│       └── utils/          # API client (retry logic), money helpers
├── render.yaml             # Render Blueprint for deployment
└── README.md
```

---

## Key Design Decisions

### 1. Idempotency Strategy

**Problem:** Users may click submit multiple times, refresh after submitting, or experience network timeouts that trigger automatic retries. Without idempotency, each retry creates a duplicate expense.

**Solution:**

1. The frontend generates a **UUID v4** (`crypto.randomUUID()`) when the form mounts.
2. This UUID is sent as `idempotency_key` with every POST request.
3. The database enforces a `UNIQUE` constraint on `idempotency_key`.
4. On duplicate insert attempt:
   - SQLite raises `SQLITE_CONSTRAINT_UNIQUE`.
   - The service catches this, looks up the existing record, and returns it with `{ duplicate: true }` and HTTP `200`.
5. A **new UUID is generated only after confirmed success**, ensuring retries of a failed submission reuse the same key.

**Why this works:**
- The UNIQUE constraint is enforced **atomically at the database level** — no race conditions.
- SQLite serializes all writes (single-writer model), so concurrent duplicate POSTs are safely handled.
- The client never needs to check for duplicates; the server handles it transparently.
- The API consumer can retry indefinitely without risk.

### 2. Money Handling (Branded Integer Cents)

**Problem:** IEEE 754 floating-point arithmetic produces rounding errors (e.g., `0.1 + 0.2 !== 0.3`). Financial calculations require exact precision.

**Solution:**
- All monetary values are stored and transmitted as **integer cents** (e.g., `$12.50` → `1250`).
- TypeScript enforces this with a **branded type**: `type Cents = number & { readonly __brand: 'Cents' }`.
- The `asCents()` helper is the only way to create a `Cents` value — forcing explicit conversion at API boundaries.
- The database column has `CHECK(amount > 0)` — no zero or negative amounts at the DB level.
- Totals are computed via `SQL SUM()` on integer columns — no floating-point accumulation errors.

### 3. Type System Design

```typescript
// Branded type — prevents accidental float assignment
type Cents = number & { readonly __brand: 'Cents' };

// Literal union — typos caught at compile time
type ExpenseCategory = 'food' | 'transport' | 'utilities' | ...;

// Discriminated union — forces exhaustive handling
type ValidationResult =
  | { valid: true }
  | { valid: false; errors: Record<string, string> };

// Typed error hierarchy — structured error responses
class AppError extends Error {
  constructor(message: string, public readonly statusCode: number) { ... }
}
```

### 4. Persistence: SQLite (better-sqlite3)

**Why SQLite:**
- Zero configuration, no external services.
- ACID-compliant with WAL mode for concurrent reads.
- Synchronous API (`better-sqlite3`) eliminates callback/promise complexity.
- Prepared statements for safety and performance.
- Sufficient for single-user/small-team personal finance tool.

### 5. Resilience

- **Frontend retry logic:** Exponential backoff (500ms × 2^attempt) with max 3 retries.
- **Retry discrimination:** Only retries on 5xx and network errors. 4xx (validation) errors are never retried.
- **Double-click protection:** Submit button disabled during request.
- **Graceful shutdown:** `SIGTERM`/`SIGINT` handlers close DB connections cleanly.
- **Structured logging:** JSON-line format with `[expense:create]` prefixed log messages.

---

## API Reference

### `POST /api/expenses`

Create an expense (idempotent).

**Request body:**
```json
{
  "idempotency_key": "550e8400-e29b-41d4-a716-446655440000",
  "amount": 1250,
  "category": "food",
  "description": "Lunch at cafe",
  "date": "2026-04-26"
}
```

| Field             | Type    | Required | Notes                                    |
|-------------------|---------|----------|------------------------------------------|
| `idempotency_key` | string  | yes      | UUID, must be unique per expense         |
| `amount`          | integer | yes      | Cents, > 0, max 999,999,999             |
| `category`        | string  | yes      | One of: food, transport, utilities, entertainment, healthcare, shopping, education, housing, other |
| `description`     | string  | no       | Max 500 characters                       |
| `date`            | string  | yes      | ISO 8601 date (YYYY-MM-DD)              |

**Responses:**

| Status | Meaning             | Body                                      |
|--------|----------------------|-------------------------------------------|
| `201`  | Created              | `{ expense: {...}, duplicate: false }`    |
| `200`  | Duplicate detected   | `{ expense: {...}, duplicate: true }`     |
| `400`  | Validation error     | `{ error: "...", fields: {...} }`         |
| `500`  | Server error         | `{ error: "Internal server error" }`      |

### `GET /api/expenses`

List expenses with optional filtering.

**Query parameters:**

| Param      | Type   | Default     | Notes                          |
|------------|--------|-------------|--------------------------------|
| `category` | string | —           | Filter by category (lowercase) |
| `sort`     | string | `date_desc` | Only `date_desc` supported     |

**Response:**
```json
{
  "expenses": [{ "id": 1, "amount": 1250, "category": "food", ... }],
  "total": 5849,
  "count": 3,
  "categories": ["food", "transport"]
}
```

### `GET /api/health`

```json
{ "status": "ok", "timestamp": "2026-04-26T11:00:00.000Z" }
```

---

## Local Setup

### Prerequisites
- Node.js ≥ 18.0.0
- npm

### Install & Run

```bash
# Clone the repo
git clone <your-repo-url>
cd expense-tracker

# Install backend dependencies
cd backend
npm install

# Install frontend dependencies
cd ../frontend
npm install

# --- Development (two terminals) ---

# Terminal 1: Start backend with hot-reload (port 3001)
cd backend
npm run dev

# Terminal 2: Start frontend dev server (port 5173, proxies /api → :3001)
cd frontend
npm run dev

# Open http://localhost:5173
```

### Build & Run (Production Mode)

```bash
cd backend
npm run build    # Compiles TypeScript → dist/
npm start        # Runs dist/index.js
```

### Run Tests

```bash
cd backend
npm test         # Runs via tsx (no build needed)
```

---

## Deployment (Render — Single Service)

The application is designed for **single-service deployment**: Express serves both the API and the built React frontend from `frontend/dist`.

### Render Web Service

1. Push the repo to GitHub.

2. Go to [Render Dashboard](https://dashboard.render.com) → **New** → **Web Service**.

3. Connect your GitHub repo and configure:

| Setting          | Value                                                                                        |
|------------------|----------------------------------------------------------------------------------------------|
| Root Directory   | `backend`                                                                                    |
| Build Command    | `npm install && npm run build && cd ../frontend && npm install && npm run build`              |
| Start Command    | `npm start`                                                                                  |

4. Add environment variable: `NODE_ENV` = `production`

5. Click **Deploy Web Service**.

**Environment variables reference:**

| Variable   | Default                  | Description                                  |
|------------|--------------------------|----------------------------------------------|
| `PORT`     | `3001`                   | Server port (Render sets this automatically) |
| `NODE_ENV` | `development`            | Set to `production`                          |
| `DB_PATH`  | `./data/expenses.db`     | SQLite database path                         |
| `LOG_LEVEL`| `info`                   | `debug`, `info`, `warn`, `error`             |

### Important: SQLite on Render

Render's free tier uses **ephemeral filesystems** — the SQLite database file will be lost on each deploy. For a persistent database:
- Use Render's **Persistent Disk** ($0.25/GB/month) mounted at `/data`, then set `DB_PATH=/data/expenses.db`.
- Or migrate to PostgreSQL for production-scale persistence.

---

## Trade-offs & Scope Decisions

| Decision | Rationale |
|----------|-----------|
| SQLite over PostgreSQL | Zero-config, ACID-compliant, perfect for single-service deployment. Trades horizontal scalability for simplicity. |
| TypeScript with branded types | Adds compile-time safety for money and categories without runtime overhead. The branded `Cents` type is erased at compile time. |
| `@types/*` in dependencies | Required because Render builds with `NODE_ENV=production` which skips devDependencies. Trade-off: slightly larger install, but necessary for CI/CD. |
| Fixed category list | Prevents typos and normalizes data. Trades flexibility for consistency. |
| No authentication | Out of scope for a personal finance tool exercise. Would add JWT/session auth in production. |
| No pagination | Acceptable for personal expense volumes. Would add cursor-based pagination at scale. |
| No edit/delete | Intentionally omitted to keep the scope focused on correctness. Trivial to add. |
| Server-computed totals | `SUM()` in SQL is more accurate and efficient than client-side reduction over integer cents. |
| Frontend stays JSX | The assignment focus is backend engineering. React frontend is stable and working — migrating it to TSX adds no correctness value. |

---

## What I Would Add Next

1. **Edit and delete** expenses (with soft-delete for audit trail)
2. **Zod validation** replacing manual validation (schema-first, auto-inferred types)
3. **Category summary view** (total per category, pie chart)
4. **Pagination** (cursor-based for stable ordering)
5. **Authentication** (JWT or session-based)
6. **PostgreSQL migration** for multi-instance deployments
7. **E2E tests** (Playwright) for critical user flows
8. **Rate limiting** on POST endpoint

---

## Tech Stack

| Layer    | Technology                                   |
|----------|----------------------------------------------|
| Language | TypeScript 5, strict mode                    |
| Frontend | React 19, Vite 8                             |
| Backend  | Node.js, Express 4                           |
| Database | SQLite (better-sqlite3), WAL mode            |
| Testing  | Node.js built-in test runner + tsx            |
| Styling  | Vanilla CSS, Inter font                      |
| Deploy   | Render (single-service, Blueprint)           |
