/**
 * Core domain types for the expense tracker.
 *
 * Money is represented as integer cents (branded type) to prevent
 * accidental float contamination. Categories are a union type
 * matching the DB CHECK constraint.
 */

/** Integer cents — branded type prevents accidental float assignment */
export type Cents = number & { readonly __brand: 'Cents' };

/** Helper to cast a validated integer to Cents */
export function asCents(value: number): Cents {
  return value as Cents;
}

/** Allowed expense categories (matches DB constraint) */
export const ALLOWED_CATEGORIES = [
  'food',
  'transport',
  'utilities',
  'entertainment',
  'healthcare',
  'shopping',
  'education',
  'housing',
  'other',
] as const;

export type ExpenseCategory = (typeof ALLOWED_CATEGORIES)[number];

/** Expense record as stored in SQLite */
export interface Expense {
  id: number;
  idempotency_key: string;
  amount: Cents;
  category: ExpenseCategory;
  description: string;
  date: string;       // ISO 8601 date (YYYY-MM-DD)
  created_at: string; // ISO 8601 datetime from SQLite
}

/** Fields required to insert a new expense */
export interface CreateExpenseInput {
  idempotency_key: string;
  amount: Cents;
  category: ExpenseCategory;
  description: string;
  date: string;
}

/** Filter options for listing expenses */
export interface ListExpensesFilter {
  category?: ExpenseCategory;
}
