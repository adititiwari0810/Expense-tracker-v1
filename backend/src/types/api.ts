/**
 * API request/response type contracts.
 *
 * These types define the HTTP boundary — what the client sends
 * and what the server returns. Kept separate from domain types
 * because the API body uses raw numbers (not branded Cents).
 */

import type { Expense, Cents } from './expense';

// ─── Request Types ───────────────────────────────────────────

/** POST /api/expenses — raw request body (before validation) */
export interface CreateExpenseRequest {
  idempotency_key: unknown;
  amount: unknown;
  category: unknown;
  description?: unknown;
  date: unknown;
}

/** GET /api/expenses — query parameters */
export interface ListExpensesQuery {
  category?: string;
  sort?: string;
}

// ─── Response Types ──────────────────────────────────────────

/** POST /api/expenses — success response */
export interface CreateExpenseResponse {
  expense: Expense;
  duplicate: boolean;
}

/** GET /api/expenses — success response */
export interface ListExpensesResponse {
  expenses: Expense[];
  total: Cents;
  count: number;
  categories: string[];
}

/** Error response shape (400 / 500) */
export interface ErrorResponse {
  error: string;
  fields?: Record<string, string>;
}

/** Health check response */
export interface HealthResponse {
  status: 'ok';
  timestamp: string;
}

// ─── Validation ──────────────────────────────────────────────

/** Discriminated union for validation results */
export type ValidationResult =
  | { valid: true }
  | { valid: false; errors: Record<string, string> };
