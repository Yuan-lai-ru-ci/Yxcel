import * as XLSX from "xlsx";
import * as path from "path";
import * as fs from "fs";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXPORTS_DIR = path.join(__dirname, "..", "data", "exports");

/**
 * 将查询结果写入 Excel 文件
 * @returns 生成的 Excel 文件绝对路径
 */
export function writeResultsToExcel(
  columns: string[],
  rows: Record<string, unknown>[],
  sheetName: string,
  fileName?: string,
): string {
  // 确保导出目录存在
  fs.mkdirSync(EXPORTS_DIR, { recursive: true });

  // 生成文件名：查询结果_时间戳.xlsx
  const timestamp = new Date()
    .toISOString()
    .replace(/[:.]/g, "-")
    .slice(0, 19);
  const exportFileName = fileName || `查询结果_${timestamp}.xlsx`;
  const exportPath = path.join(EXPORTS_DIR, exportFileName);

  // 组装工作表数据：[列名行, ...数据行]
  const sheetData: unknown[][] = [columns];
  for (const row of rows) {
    sheetData.push(columns.map((col) => row[col] ?? ""));
  }

  const ws = XLSX.utils.aoa_to_sheet(sheetData);

  // 设置列宽：取列名长度和该列最长值的较大者
  const colWidths = columns.map((col) => {
    let maxLen = col.length;
    for (const row of rows) {
      const v = row[col];
      const len = v === null || v === undefined ? 0 : String(v).length;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(maxLen + 4, 60) }; // 最大 60 字符宽
  });
  ws["!cols"] = colWidths;

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31)); // sheet 名最长 31 字符
  XLSX.writeFile(wb, exportPath);

  return exportPath;
}
