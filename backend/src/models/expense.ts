/**
 * Data access layer for expenses.
 *
 * All DB operations go through this module. No raw SQL elsewhere.
 * Uses prepared statements for safety and performance.
 */

import { getDb } from '../db/database';
import type { Expense, CreateExpenseInput, ListExpensesFilter, Cents } from '../types/expense';
import { asCents } from '../types/expense';

const ExpenseModel = {
  /**
   * Insert a new expense. Returns the inserted row.
   * Throws if idempotency_key already exists (UNIQUE constraint).
   */
  create(input: CreateExpenseInput): Expense {
    const db = getDb();
    const stmt = db.prepare(`
      INSERT INTO expenses (idempotency_key, amount, category, description, date)
      VALUES (@idempotency_key, @amount, @category, @description, @date)
    `);

    const result = stmt.run({
      idempotency_key: input.idempotency_key,
      amount: input.amount,
      category: input.category.toLowerCase(),
      description: input.description || '',
      date: input.date,
    });

    const created = this.findById(Number(result.lastInsertRowid));
    if (!created) {
      throw new Error('Failed to retrieve created expense');
    }
    return created;
  },

  /**
   * Find an expense by its idempotency_key.
   * Used to return existing record on duplicate POST.
   */
  findByIdempotencyKey(key: string): Expense | null {
    const db = getDb();
    const stmt = db.prepare('SELECT * FROM expenses WHERE idempotency_key = ?');
    return (stmt.get(key) as Expense) || null;
  },

  /**
   * Find an expense by ID.
   */
  findById(id: number): Expense | null {
    const db = getDb();
    const stmt = db.prepare('SELECT * FROM expenses WHERE id = ?');
    return (stmt.get(id) as Expense) || null;
  },

  /**
   * List expenses with optional category filter.
   * Always sorted by date descending (newest first), then by created_at descending.
   */
  list(filter: ListExpensesFilter = {}): Expense[] {
    const db = getDb();
    let sql = 'SELECT * FROM expenses';
    const params: Record<string, string> = {};

    if (filter.category) {
      sql += ' WHERE category = @category';
      params.category = filter.category.toLowerCase();
    }

    sql += ' ORDER BY date DESC, created_at DESC';

    const stmt = db.prepare(sql);
    return stmt.all(params) as Expense[];
  },

  /**
   * Get the sum of amounts for expenses matching the filter.
   * Returns an integer (cents). Uses SQL SUM for accuracy.
   */
  getTotal(filter: ListExpensesFilter = {}): Cents {
    const db = getDb();
    let sql = 'SELECT COALESCE(SUM(amount), 0) as total FROM expenses';
    const params: Record<string, string> = {};

    if (filter.category) {
      sql += ' WHERE category = @category';
      params.category = filter.category.toLowerCase();
    }

    const stmt = db.prepare(sql);
    const row = stmt.get(params) as { total: number };
    return asCents(row.total);
  },

  /**
   * Get distinct categories that have expenses.
   */
  getCategories(): string[] {
    const db = getDb();
    const stmt = db.prepare('SELECT DISTINCT category FROM expenses ORDER BY category');
    return (stmt.all() as Array<{ category: string }>).map((row) => row.category);
  },
};

export default ExpenseModel;
