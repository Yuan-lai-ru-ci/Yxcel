// ── Column definition ──

export interface ColumnDef {
  name: string;
  type: "text" | "number" | "date";
}

// ── Sheet schema ──

export interface SheetSchema {
  name: string;
  columns: ColumnDef[];
  row_count: number;
}

// ── Excel document record ──

export interface ExcelDocument {
  id: string;
  file_name: string;
  file_path: string;
  file_size: number;
  sheet_count: number;
  row_count: number;
  status: "processing" | "ready" | "error";
  error_msg: string | null;
  sheet_schemas: string | null;
  created_at: string;
  updated_at: string;
}

// ── Excel row data record ──

export interface ExcelRow {
  id: string;
  document_id: string;
  sheet_name: string;
  row_index: number;
  data: string;
  created_at: string;
}

// ── Query plan ──

export interface QueryPlan {
  document_id: string;
  sheet_name: string;
  filters?: Array<{ column: string; op: string; value: string }>;
  aggregations?: Array<{ function: string; column: string; alias?: string }>;
  group_by?: string[];
  order_by?: { column: string; direction: "asc" | "desc" };
  limit?: number;
}

// ── Query result ──

export interface QueryResult {
  columns: string[];
  rows: Record<string, unknown>[];
  total: number;
  summary: string;
}

// ── Excel parse result ──

export interface ParseResult {
  sheetSchemas: SheetSchema[];
  totalRows: number;
  rows: Array<{
    sheet_name: string;
    row_index: number;
    data: Record<string, unknown>;
  }>;
}
