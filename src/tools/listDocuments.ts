import { getDB } from "../db.js";
import type { ExcelDocument, SheetSchema } from "../types.js";

export interface ListDocumentsResult {
  documents: Array<Omit<ExcelDocument, "sheet_schemas"> & { sheet_schemas: SheetSchema[] | null }>;
}

export function listDocumentsHandler(status?: string): ListDocumentsResult {
  const db = getDB();

  let query = `SELECT * FROM excel_documents`;
  const params: unknown[] = [];

  if (status) {
    query += ` WHERE status = ?`;
    params.push(status);
  }

  query += ` ORDER BY created_at DESC LIMIT 200`;

  const rows = db.prepare(query).all(...params) as Array<Record<string, unknown>>;

  const documents = rows.map(r => ({
    id: r.id as string,
    file_name: r.file_name as string,
    file_path: r.file_path as string,
    file_size: r.file_size as number,
    sheet_count: r.sheet_count as number,
    row_count: r.row_count as number,
    status: r.status as ExcelDocument["status"],
    error_msg: r.error_msg as string | null,
    sheet_schemas: r.sheet_schemas
      ? (JSON.parse(r.sheet_schemas as string) as SheetSchema[])
      : null,
    created_at: r.created_at as string,
    updated_at: r.updated_at as string,
  }));

  return { documents };
}
