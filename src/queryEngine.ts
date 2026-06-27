import { getDB } from "./db.js";
import type { QueryPlan, QueryResult } from "./types.js";

export function executeQueryPlan(plan: QueryPlan): QueryResult {
  const db = getDB();

  // Load all rows for the target sheet
  const stmt = db.prepare(
    `SELECT data FROM excel_rows
     WHERE document_id = ? AND sheet_name = ?
     ORDER BY row_index ASC`
  );
  const rawRows = stmt.all(plan.document_id, plan.sheet_name) as Array<{ data: string }>;
  const allRows = rawRows.map(r => JSON.parse(r.data) as Record<string, unknown>);

  // ── Number-string auto-conversion helper ──
  function toNumberIfPossible(v: unknown): number | null {
    if (typeof v === "number") return v;
    if (typeof v === "string") {
      // Remove thousand separators
      const cleaned = v.replace(/,/g, "").trim();
      const n = Number(cleaned);
      if (!isNaN(n) && cleaned !== "") return n;
    }
    return null;
  }

  function compareValues(cellVal: unknown, filterVal: string, op: string): boolean {
    const cellNum = toNumberIfPossible(cellVal);
    const filterNum = toNumberIfPossible(filterVal);

    // When both can be converted to numbers, use numeric comparison
    // (avoids string comparison pitfalls like "1500" < "200")
    if (cellNum !== null && filterNum !== null) {
      switch (op) {
        case "=": case "eq": return cellNum === filterNum;
        case "!=": case "neq": return cellNum !== filterNum;
        case ">": case "gt": return cellNum > filterNum;
        case "<": case "lt": return cellNum < filterNum;
        case ">=": case "gte": return cellNum >= filterNum;
        case "<=": case "lte": return cellNum <= filterNum;
        default: break;
      }
    }

    // String comparison
    const cellStr = String(cellVal);
    switch (op) {
      case "=": case "eq": return cellStr === filterVal;
      case "!=": case "neq": return cellStr !== filterVal;
      case ">": case "gt": return cellNum !== null ? cellNum > Number(filterVal) : cellStr > filterVal;
      case "<": case "lt": return cellNum !== null ? cellNum < Number(filterVal) : cellStr < filterVal;
      case ">=": case "gte": return cellNum !== null ? cellNum >= Number(filterVal) : cellStr >= filterVal;
      case "<=": case "lte": return cellNum !== null ? cellNum <= Number(filterVal) : cellStr <= filterVal;
      case "contains": return cellStr.includes(filterVal);
      case "not_contains": return !cellStr.includes(filterVal);
      case "in": return filterVal.split(/[,，]/).map(s => s.trim()).includes(cellStr);
      case "not_in": return !filterVal.split(/[,，]/).map(s => s.trim()).includes(cellStr);
      case "between": {
        const parts = filterVal.split(/[,，]/).map(s => s.trim());
        if (parts.length < 2) return false;
        const lo = toNumberIfPossible(parts[0]), hi = toNumberIfPossible(parts[1]);
        if (lo !== null && hi !== null && cellNum !== null) return cellNum >= lo && cellNum <= hi;
        return cellStr >= parts[0] && cellStr <= parts[1];
      }
      case "is_null": return cellVal === null || cellVal === undefined;
      default: return true;
    }
  }

  // ── Filter ──
  let filtered = allRows;
  if (plan.filters && plan.filters.length > 0) {
    filtered = filtered.filter(row =>
      plan.filters!.every(f => {
        const cellVal = row[f.column];
        if (cellVal === null || cellVal === undefined) return f.op === "is_null";
        return compareValues(cellVal, f.value, f.op);
      })
    );
  }

  const originalTotal = allRows.length;
  const filteredCount = filtered.length;

  let resultColumns: string[] = [];
  let resultRows: Record<string, unknown>[] = [];

  if (plan.group_by && plan.group_by.length > 0 && plan.aggregations && plan.aggregations.length > 0) {
    // ── Group-by aggregation ──
    const groups = new Map<string, Record<string, unknown>[]>();
    for (const row of filtered) {
      const key = plan.group_by.map(col => String(row[col] ?? "")).join("||");
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(row);
    }

    resultColumns = [...plan.group_by, ...plan.aggregations.map(a => a.alias || `${a.function}_${a.column}`)];

    for (const [, groupRows] of groups) {
      const resultRow: Record<string, unknown> = {};
      for (const col of plan.group_by) {
        resultRow[col] = groupRows[0][col];
      }
      const aggs: Array<{ function: string; column: string; alias?: string }> = plan.aggregations;
      for (const agg of aggs) {
        const alias: string = agg.alias || `${agg.function}_${agg.column}`;
        const values = groupRows.map(r => r[agg.column]).filter(v => v !== null && v !== undefined);
        resultRow[alias] = computeAggregate(agg.function, values);
      }
      resultRows.push(resultRow);
    }
  } else if (plan.aggregations && plan.aggregations.length > 0) {
    // ── Full aggregation (no grouping) ──
    resultColumns = plan.aggregations.map(a => a.alias || `${a.function}_${a.column}`);
    const resultRow: Record<string, unknown> = {};
    for (const agg of plan.aggregations) {
      const alias: string = agg.alias || `${agg.function}_${agg.column}`;
      const values = filtered.map(r => r[agg.column]).filter(v => v !== null && v !== undefined);
      resultRow[alias] = computeAggregate(agg.function, values);
    }
    resultRows = [resultRow];
  } else {
    // ── Detail rows ──
    resultColumns = (plan.group_by && plan.group_by.length > 0) ? plan.group_by : Object.keys(filtered[0] || {});
    resultRows = filtered;
  }

  // ── Sort ──
  if (plan.order_by) {
    const sortCol = plan.order_by.column;
    const dir = plan.order_by.direction === "desc" ? -1 : 1;
    resultRows.sort((a, b) => {
      const av = a[sortCol], bv = b[sortCol];
      if (av === null || av === undefined) return 1;
      if (bv === null || bv === undefined) return -1;
      const na = Number(av), nb = Number(bv);
      if (!isNaN(na) && !isNaN(nb)) return (na - nb) * dir;
      return String(av).localeCompare(String(bv)) * dir;
    });
  }

  // ── Limit ──
  if (plan.limit && plan.limit > 0) {
    resultRows = resultRows.slice(0, plan.limit);
  }

  let summary = `Total ${originalTotal} rows`;
  if (filteredCount < originalTotal) summary += `, ${filteredCount} after filtering`;
  summary += `, returning ${resultRows.length} rows`;

  return { columns: resultColumns, rows: resultRows, total: resultRows.length, summary };
}

export function computeAggregate(fn: string, values: unknown[]): number | null {
  if (values.length === 0) return fn === "count" ? 0 : null;
  const nums = values.map(Number);
  switch (fn) {
    case "count": return values.length;
    case "sum": return nums.reduce((a, b) => a + b, 0);
    case "avg": return nums.reduce((a, b) => a + b, 0) / nums.length;
    case "min": return Math.min(...nums);
    case "max": return Math.max(...nums);
    default: return null;
  }
}
