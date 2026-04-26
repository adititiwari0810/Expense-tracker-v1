/**
 * Business logic layer for expenses.
 *
 * Handles the idempotency check-and-insert flow.
 * Separates business rules from HTTP concerns.
 */

import ExpenseModel from '../models/expense';
import logger from '../utils/logger';
import type { Expense, CreateExpenseInput, ListExpensesFilter } from '../types/expense';
import type { ListExpensesResponse } from '../types/api';

/** SQLite error with a code property */
interface SqliteError extends Error {
  code?: string;
}

/** Result of an idempotent create operation */
export interface CreateExpenseResult {
  expense: Expense;
  created: boolean;
}

const ExpenseService = {
  /**
   * Create an expense idempotently.
   *
   * Flow:
   * 1. Attempt INSERT with the idempotency_key.
   * 2. If UNIQUE constraint violation → look up existing record, return it as duplicate.
   * 3. If success → return the new record.
   *
   * This is safe under concurrency because SQLite serializes writes
   * and the UNIQUE constraint is enforced atomically at the DB level.
   */
  createExpense(input: CreateExpenseInput): CreateExpenseResult {
    try {
      const expense = ExpenseModel.create(input);

      logger.info('[expense:create]', {
        id: expense.id,
        idempotency_key: input.idempotency_key,
        amount: input.amount,
        category: input.category,
        duplicate: false,
      });

      return { expense, created: true };
    } catch (err: unknown) {
      const sqliteErr = err as SqliteError;

      // SQLite UNIQUE constraint violation error code
      if (sqliteErr.code === 'SQLITE_CONSTRAINT_UNIQUE') {
        const existing = ExpenseModel.findByIdempotencyKey(input.idempotency_key);

        if (!existing) {
          // Should not happen, but guard against it
          logger.error('[expense:create] Duplicate detected but record not found', {
            idempotency_key: input.idempotency_key,
          });
          throw new Error('Inconsistent state: duplicate key but record missing');
        }

        logger.info('[expense:create]', {
          id: existing.id,
          idempotency_key: input.idempotency_key,
          duplicate: true,
        });

        return { expense: existing, created: false };
      }

      // Re-throw unexpected errors
      throw err;
    }
  },

  /**
   * List expenses with optional category filter.
   * Returns expenses + computed total of the filtered set.
   */
  listExpenses(filter: ListExpensesFilter = {}): ListExpensesResponse {
    const expenses = ExpenseModel.list(filter);
    const total = ExpenseModel.getTotal(filter);
    const categories = ExpenseModel.getCategories();

    return { expenses, total, count: expenses.length, categories };
  },
};

export default ExpenseService;
