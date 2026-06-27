import { getDB } from "../db.js";
import { executeQueryPlan } from "../queryEngine.js";
import { writeResultsToExcel } from "../excelWriter.js";
import type { QueryPlan, QueryResult } from "../types.js";

export interface QueryDataParams {
  document_id: string;
  sheet_name: string;
  filters?: Array<{ column: string; op: string; value: string }>;
  aggregations?: Array<{ function: string; column: string; alias?: string }>;
  group_by?: string[];
  order_by?: { column: string; direction: "asc" | "desc" };
  limit?: number;
}

export interface QueryDataResult {
  document_id: string;
  file_name: string;
  sheet_name: string;
  columns: string[];
  rows: Record<string, unknown>[];
  total: number;
  summary: string;
  /** 自动生成的 Excel 文件路径 */
  excel_path: string;
}

export function queryDataHandler(params: QueryDataParams): QueryDataResult {
  const db = getDB();

  // Validate document exists
  const doc = db.prepare("SELECT id, file_name FROM excel_documents WHERE id = ?").get(params.document_id) as
    | { id: string; file_name: string }
    | undefined;

  if (!doc) {
    throw new Error(`Document not found: ${params.document_id}`);
  }

  // Build query plan
  const plan: QueryPlan = {
    document_id: params.document_id,
    sheet_name: params.sheet_name,
    filters: params.filters,
    aggregations: params.aggregations,
    group_by: params.group_by,
    order_by: params.order_by,
    limit: params.limit,
  };

  // Execute query
  const result: QueryResult = executeQueryPlan(plan);

  // 生成导出文件名：源文件名_sheet名_时间戳.xlsx
  const timestamp = new Date()
    .toISOString()
    .replace(/[:.]/g, "-")
    .slice(0, 19);
  const baseName = doc.file_name.replace(/\.(xlsx|xls)$/i, "");
  const excelFileName = `${baseName}_${params.sheet_name}_${timestamp}.xlsx`;

  // 写入 Excel
  const excelPath = writeResultsToExcel(
    result.columns,
    result.rows,
    params.sheet_name,
    excelFileName,
  );

  return {
    document_id: params.document_id,
    file_name: doc.file_name,
    sheet_name: params.sheet_name,
    columns: result.columns,
    rows: result.rows,
    total: result.total,
    summary: result.summary,
    excel_path: excelPath,
  };
}
