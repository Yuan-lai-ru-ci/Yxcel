import * as XLSX from "xlsx";
import type { SheetSchema } from "./types.js";
import type { ParseResult } from "./types.js";

// ── Date detection ──

function isDateValue(v: unknown): v is Date {
  return v instanceof Date && !isNaN(v.getTime());
}

function looksLikeDate(s: string): boolean {
  return /^\d{2,4}[-/]\d{1,2}[-/]\d{1,2}/.test(s) ||
    /^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}/.test(s) ||
    /^\d{4}年\d{1,2}月\d{1,2}日/.test(s) ||
    /^\d{1,2}月\d{1,2}日/.test(s);
}

function detectColumnType(name: string, values: unknown[]): "text" | "number" | "date" {
  const nonEmpty = values.filter(v => v !== null && v !== undefined && v !== "");
  if (nonEmpty.length === 0) return "text";

  const lower = name.toLowerCase();
  if (/日期|时间|date|time|created|updated|生日/.test(lower)) return "date";

  let numberCount = 0;
  let dateCount = 0;

  for (const v of nonEmpty) {
    if (typeof v === "number") { numberCount++; continue; }
    if (isDateValue(v)) { dateCount++; continue; }
    if (typeof v === "string") {
      if (looksLikeDate(v)) { dateCount++; continue; }
      const n = Number(v);
      if (!isNaN(n) && v.trim() !== "") { numberCount++; continue; }
    }
  }

  const total = nonEmpty.length;
  if (dateCount / total >= 0.6) return "date";
  if (numberCount / total >= 0.7) return "number";
  return "text";
}

// ── Value normalization ──

function normalizeValue(v: unknown): unknown {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v;
  if (v instanceof Date) {
    const y = v.getFullYear();
    const m = String(v.getMonth() + 1).padStart(2, "0");
    const d = String(v.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  const s = String(v).trim();
  return s || null;
}

// ── Smart header detection: find the row with the highest "column-name density" within the first 5 rows ──

const HEADER_KEYWORDS = /序号|编号|ID|id|姓名|名称|名字|楼栋|门牌|单元|房号|电话|手机|地址|日期|时间|金额|费用|数量|备注|状态|类型|性别|年龄|身份证|户主|业主|住户/;

function scoreHeaderRow(row: unknown[]): number {
  let score = 0;
  const seen = new Set<string>();
  const nonEmptyCount = row.filter(c => c !== null && c !== undefined && String(c).trim() !== "").length;

  // Non-empty rate: more non-empty cells = more likely a header
  score += nonEmptyCount * 3;

  for (const cell of row) {
    const s = (cell !== null && cell !== undefined) ? String(cell).trim() : "";
    if (!s) { score -= 2; continue; } // Empty cells reduce score

    // Pure numbers reduce score (data row characteristic)
    if (/^\d+$/.test(s)) { score -= 2; continue; }

    // Common header keywords increase score
    if (HEADER_KEYWORDS.test(s)) { score += 5; }

    // Long text might be a description rather than a column name
    if (s.length > 20) { score -= 1; }

    // Duplicate detection (repeated values reduce score, common in data rows)
    const lower = s.toLowerCase();
    if (seen.has(lower)) { score -= 3; }
    seen.add(lower);
  }

  return score;
}

// ── Footer detection: find total/summary rows at the end ──

const FOOTER_PATTERN = /^(合计|总计|小计|平均|汇总|Total|Sum|Average|合[ 　]*计).*$/i;

function findFooterCutoff(rawRows: unknown[][]): number {
  const scanCount = Math.min(5, rawRows.length);
  for (let i = rawRows.length - scanCount; i < rawRows.length; i++) {
    const row = rawRows[i];
    if (row.length === 0) continue;
    const firstVal = row[0] !== null && row[0] !== undefined ? String(row[0]).trim() : "";
    if (FOOTER_PATTERN.test(firstVal)) return i;
  }
  return rawRows.length;
}

// ── Main interface ──

export function parseExcelBuffer(buffer: ArrayBuffer): ParseResult {
  const workbook = XLSX.read(new Uint8Array(buffer), {
    type: "array",
    cellDates: true,  // Auto-detect date cells as Date objects
  });
  const sheetNames = workbook.SheetNames;

  const sheetSchemas: SheetSchema[] = [];
  let totalRows = 0;
  const rows: ParseResult["rows"] = [];

  for (const sheetName of sheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const rawRows: unknown[][] = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      defval: "",
      blankrows: false,
    }) as unknown[][];

    if (rawRows.length < 2) continue;

    // ── Footer cutoff ──
    const footerCutoff = findFooterCutoff(rawRows);
    const bodyRows = rawRows.slice(0, footerCutoff);

    if (bodyRows.length < 2) continue;

    // ── Smart header scan ──
    const scanCount = Math.min(5, bodyRows.length - 1);
    let bestIdx = 0;
    let bestScore = -Infinity;

    for (let i = 0; i < scanCount; i++) {
      const s = scoreHeaderRow(bodyRows[i]);
      if (s > bestScore) { bestScore = s; bestIdx = i; }
    }

    const rawHeaders = bodyRows[bestIdx] as string[];
    const headerCounts = new Map<string, number>();
    const headers = rawHeaders.map((h) => {
      let name = (h !== null && h !== undefined && String(h).trim() !== "")
        ? String(h).trim()
        : `col_${Math.random().toString(36).slice(2, 6)}`;
      const cnt = headerCounts.get(name) || 0;
      headerCounts.set(name, cnt + 1);
      if (cnt > 0) name = `${name}_${cnt + 1}`;
      return name;
    });

    const dataRows = bodyRows.slice(bestIdx + 1);

    // ── Type sampling ──
    const sampleIndices = [
      ...Array.from({ length: Math.min(20, dataRows.length) }, (_, i) => i),
      ...Array.from({ length: Math.min(5, dataRows.length) }, (_, i) => dataRows.length - 1 - i),
    ];
    const uniqueIndices = [...new Set(sampleIndices)].sort((a, b) => a - b);

    const columns = headers.map((name, colIdx) => {
      const samples = uniqueIndices.map(i => dataRows[i]?.[colIdx]);
      return { name, type: detectColumnType(name, samples) };
    });

    // ── Generate data rows (filter all-null rows) ──
    let dataRowCount = 0;
    for (let i = 0; i < dataRows.length; i++) {
      const data: Record<string, unknown> = {};
      let allNull = true;
      for (let c = 0; c < headers.length; c++) {
        const v = normalizeValue(dataRows[i]?.[c]);
        data[headers[c]] = v;
        if (v !== null) allNull = false;
      }
      if (allNull) continue; // Skip all-null rows
      rows.push({ sheet_name: sheetName, row_index: dataRowCount, data });
      dataRowCount++;
    }

    sheetSchemas.push({ name: sheetName, columns, row_count: dataRowCount });
    totalRows += dataRowCount;
  }

  return { sheetSchemas, totalRows, rows };
}
