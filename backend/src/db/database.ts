/**
 * SQLite database initialization and migration.
 *
 * Uses better-sqlite3 for synchronous, transactional access.
 * The UNIQUE constraint on idempotency_key is the core mechanism
 * for preventing duplicate expense records.
 */

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import logger from '../utils/logger';

const DB_PATH: string = process.env.DB_PATH || path.join(__dirname, '..', '..', 'data', 'expenses.db');

let db: BetterSqlite3.Database | undefined;

export function getDb(): BetterSqlite3.Database {
  if (!db) {
    const dbDir = path.dirname(DB_PATH);
    fs.mkdirSync(dbDir, { recursive: true });

    db = new Database(DB_PATH);

    // Enable WAL mode for better concurrent read performance
    db.pragma('journal_mode = WAL');
    // Enforce foreign keys
    db.pragma('foreign_keys = ON');

    runMigrations(db);
    logger.info('Database initialized', { path: DB_PATH });
  }
  return db;
}

function runMigrations(database: BetterSqlite3.Database): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS expenses (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      idempotency_key TEXT    NOT NULL UNIQUE,
      amount          INTEGER NOT NULL CHECK(amount > 0),
      category        TEXT    NOT NULL,
      description     TEXT    NOT NULL DEFAULT '',
      date            TEXT    NOT NULL,
      created_at      TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_expenses_category ON expenses(category);
    CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(date);
    CREATE INDEX IF NOT EXISTS idx_expenses_idempotency ON expenses(idempotency_key);
  `);
  logger.info('Database migrations complete');
}

export function closeDb(): void {
  if (db) {
    db.close();
    db = undefined;
    logger.info('Database connection closed');
  }
}
