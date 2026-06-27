import { getDB } from "../db.js";
import type { ColumnDef, SheetSchema } from "../types.js";

export interface SheetInfo {
  name: string;
  columns: ColumnDef[];
  row_count: number;
  sample_rows: Record<string, unknown>[];
}

export interface GetSchemaResult {
  document_id: string;
  file_name: string;
  sheets: SheetInfo[];
}

export function getSchemaHandler(documentId: string): GetSchemaResult {
  const db = getDB();

  // Check document exists and get metadata
  const doc = db.prepare("SELECT * FROM excel_documents WHERE id = ?").get(documentId) as
    | Record<string, unknown>
    | undefined;

  if (!doc) {
    throw new Error(`Document not found: ${documentId}`);
  }

  const sheetSchemas: SheetSchema[] = doc.sheet_schemas
    ? (JSON.parse(doc.sheet_schemas as string) as SheetSchema[])
    : [];

  // For each sheet, fetch up to 5 sample rows
  const sheets: SheetInfo[] = [];

  for (const schema of sheetSchemas) {
    const rawRows = db.prepare(
      `SELECT data FROM excel_rows
       WHERE document_id = ? AND sheet_name = ?
       ORDER BY row_index ASC
       LIMIT 5`
    ).all(documentId, schema.name) as Array<{ data: string }>;

    const sample_rows = rawRows.map(r => JSON.parse(r.data) as Record<string, unknown>);

    sheets.push({
      name: schema.name,
      columns: schema.columns,
      row_count: schema.row_count,
      sample_rows,
    });
  }

  return {
    document_id: documentId,
    file_name: doc.file_name as string,
    sheets,
  };
}
