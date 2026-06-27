import Database from "better-sqlite3";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DB_PATH = path.join(__dirname, "..", "data", "yxcel.db");

let db: Database.Database;
let initialized = false;

export function getDB(): Database.Database {
  if (!db) throw new Error("Database not initialized. Call initDB() first.");
  return db;
}

export function initDB(customDbPath?: string): void {
  if (initialized) return;

  const DB_PATH = customDbPath || process.env.DB_PATH || DEFAULT_DB_PATH;

  // Ensure data directory exists
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

  // Migration: if old db exists and new doesn't, copy it over
  if (!fs.existsSync(DB_PATH)) {
    const OLD_PATH = path.join(path.dirname(DB_PATH), "zhihuishequ-mcp.db");
    if (fs.existsSync(OLD_PATH)) {
      try {
        fs.copyFileSync(OLD_PATH, DB_PATH);
        console.error(`[yxcel] Migrated database: ${OLD_PATH} → ${DB_PATH}`);
      } catch {
        // If locked, start fresh — old db may still be in use by previous process
      }
    }
  }

  db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  db.exec(`
    CREATE TABLE IF NOT EXISTS excel_documents (
      id TEXT PRIMARY KEY,
      file_name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      file_size INTEGER NOT NULL DEFAULT 0,
      sheet_count INTEGER NOT NULL DEFAULT 0,
      row_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'processing' CHECK(status IN ('processing','ready','error')),
      error_msg TEXT,
      sheet_schemas TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS excel_rows (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES excel_documents(id) ON DELETE CASCADE,
      sheet_name TEXT NOT NULL,
      row_index INTEGER NOT NULL,
      data TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_excel_rows_doc ON excel_rows(document_id);
    CREATE INDEX IF NOT EXISTS idx_excel_rows_sheet ON excel_rows(document_id, sheet_name);
  `);

  initialized = true;
}
