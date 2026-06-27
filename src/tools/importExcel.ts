import fs from "fs";
import path from "path";
import { v4 as uuid } from "uuid";
import { getDB } from "../db.js";
import { parseExcelBuffer } from "../excelParser.js";
import type { SheetSchema } from "../types.js";

export interface ImportExcelResult {
  success: boolean;
  document_id: string;
  file_name: string;
  sheet_count: number;
  row_count: number;
  schemas: SheetSchema[];
}

export function importExcelHandler(filePath: string): ImportExcelResult {
  // Validate file exists
  if (!fs.existsSync(filePath)) {
    throw new Error(`File not found: ${filePath}`);
  }

  // Validate file extension
  const ext = path.extname(filePath).toLowerCase();
  if (![".xlsx", ".xls"].includes(ext)) {
    throw new Error(`Unsupported file format "${ext}". Only .xlsx and .xls are supported.`);
  }

  const db = getDB();
  const docId = uuid();
  const fileName = path.basename(filePath);
  const fileSize = fs.statSync(filePath).size;

  // Insert document record with "processing" status
  db.prepare(
    `INSERT INTO excel_documents (id, file_name, file_path, file_size, status)
     VALUES (?, ?, ?, ?, 'processing')`
  ).run(docId, fileName, filePath, fileSize);

  try {
    // Read file and parse
    const buffer = fs.readFileSync(filePath);
    const arrayBuffer = buffer.buffer.slice(
      buffer.byteOffset,
      buffer.byteOffset + buffer.byteLength
    ) as ArrayBuffer;
    const { sheetSchemas, totalRows, rows } = parseExcelBuffer(arrayBuffer);

    // Batch insert rows within a transaction
    const insertRow = db.prepare(
      "INSERT INTO excel_rows (id, document_id, sheet_name, row_index, data) VALUES (?, ?, ?, ?, ?)"
    );

    const insertMany = db.transaction(() => {
      for (const row of rows) {
        insertRow.run(uuid(), docId, row.sheet_name, row.row_index, JSON.stringify(row.data));
      }
    });
    insertMany();

    // Update document to "ready"
    db.prepare(
      `UPDATE excel_documents
       SET status = 'ready', sheet_count = ?, row_count = ?, sheet_schemas = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(sheetSchemas.length, totalRows, JSON.stringify(sheetSchemas), docId);

    return {
      success: true,
      document_id: docId,
      file_name: fileName,
      sheet_count: sheetSchemas.length,
      row_count: totalRows,
      schemas: sheetSchemas,
    };
  } catch (err) {
    // Update document to "error" state
    const errorMsg = err instanceof Error ? err.message : String(err);
    db.prepare(
      `UPDATE excel_documents SET status = 'error', error_msg = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(errorMsg, docId);
    throw new Error(`Excel parse failed: ${errorMsg}`);
  }
}
