/**
 * Express route handlers for /api/expenses.
 *
 * Thin HTTP layer: validates input, calls service, formats response.
 * All business logic lives in expenseService.
 */

import { Router, type Request, type Response } from 'express';
import { validateExpense, ALLOWED_CATEGORIES } from '../utils/validation';
import ExpenseService from '../services/expenseService';
import logger from '../utils/logger';
import { asCents, type ExpenseCategory } from '../types/expense';
import type { CreateExpenseResponse, ErrorResponse } from '../types/api';

const router = Router();

/**
 * POST /api/expenses
 *
 * Create an expense idempotently.
 * - 201: New expense created
 * - 200: Duplicate detected (same idempotency_key), returns existing record
 * - 400: Validation error
 * - 500: Unexpected server error
 */
router.post('/', (req: Request, res: Response<CreateExpenseResponse | ErrorResponse>) => {
  try {
    const validation = validateExpense(req.body as Record<string, unknown>);
    if (!validation.valid) {
      return res.status(400).json({
        error: 'Validation failed',
        fields: validation.errors,
      });
    }

    const { idempotency_key, amount, category, description, date } = req.body as {
      idempotency_key: string;
      amount: number;
      category: string;
      description?: string;
      date: string;
    };

    const { expense, created } = ExpenseService.createExpense({
      idempotency_key,
      amount: asCents(amount),
      category: category.toLowerCase() as ExpenseCategory,
      description: description || '',
      date,
    });

    const status = created ? 201 : 200;
    return res.status(status).json({
      expense,
      duplicate: !created,
    });
  } catch (err: unknown) {
    const error = err as Error;
    logger.error('POST /api/expenses failed', {
      error: error.message,
      stack: error.stack,
    });
    return res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * GET /api/expenses
 *
 * List expenses with optional filtering.
 * Query params:
 *   - category: filter by category (lowercase)
 *   - sort: only "date_desc" supported (default)
 */
router.get('/', (req: Request, res: Response) => {
  try {
    const category = req.query.category as string | undefined;

    // Validate category if provided
    if (category && !ALLOWED_CATEGORIES.includes(category.toLowerCase() as ExpenseCategory)) {
      return res.status(400).json({
        error: `Invalid category. Must be one of: ${ALLOWED_CATEGORIES.join(', ')}`,
      } satisfies ErrorResponse);
    }

    const result = ExpenseService.listExpenses({
      category: category ? (category.toLowerCase() as ExpenseCategory) : undefined,
    });

    return res.json(result);
  } catch (err: unknown) {
    const error = err as Error;
    logger.error('GET /api/expenses failed', {
      error: error.message,
      stack: error.stack,
    });
    return res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
