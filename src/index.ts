import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { initDB } from "./db.js";
import { importExcelHandler } from "./tools/importExcel.js";
import { listDocumentsHandler } from "./tools/listDocuments.js";
import { queryDataHandler } from "./tools/queryData.js";
import { getSchemaHandler } from "./tools/getSchema.js";
import { deleteDocumentHandler } from "./tools/deleteDocument.js";

// ── Initialize database ──
initDB();

// ── Create MCP server ──
const server = new McpServer({
  name: "yxcel",
  version: "1.0.0",
});

// ── Helper: wrap result as MCP text content ──
function toContent(result: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }],
  };
}

// ── Tool: import_excel ──
server.tool(
  "import_excel",
  "Import an Excel file (.xlsx or .xls) into the database. Parses all sheets, auto-detects headers and column types, and stores the data for querying.",
  {
    file_path: z.string().describe("Absolute path to the .xlsx or .xls file to import"),
  },
  async ({ file_path }) => {
    try {
      const result = await importExcelHandler(file_path);
      return toContent(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(`Import failed: ${message}`);
    }
  }
);

// ── Tool: list_documents ──
server.tool(
  "list_documents",
  "List all imported Excel documents with their metadata (sheet count, row count, status, etc.). Optionally filter by status.",
  {
    status: z
      .enum(["processing", "ready", "error"])
      .optional()
      .describe("Filter documents by status: processing, ready, or error"),
  },
  async ({ status }) => {
    try {
      const result = listDocumentsHandler(status);
      return toContent(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(`List documents failed: ${message}`);
    }
  }
);

// ── Tool: query_data ──
server.tool(
  "query_data",
  "Query data from an imported Excel sheet. Supports filters, aggregations (count/sum/avg/min/max), group-by, sorting, and row limits. Results are automatically exported to an Excel file — see excel_path in the response.",
  {
    document_id: z.string().describe("The document ID returned by import_excel"),
    sheet_name: z.string().describe("The sheet name to query"),
    filters: z
      .array(
        z.object({
          column: z.string().describe("Column name to filter on"),
          op: z
            .enum([
              "=", "!=", ">", "<", ">=", "<=",
              "contains", "not_contains",
              "in", "not_in",
              "between", "is_null",
              "eq", "neq", "gt", "lt", "gte", "lte",
            ])
            .describe("Filter operator"),
          value: z.string().describe("Filter value"),
        })
      )
      .optional()
      .describe("Array of filter conditions (AND logic)"),
    aggregations: z
      .array(
        z.object({
          function: z.enum(["count", "sum", "avg", "min", "max"]).describe("Aggregation function"),
          column: z.string().describe("Column to aggregate"),
          alias: z.string().optional().describe("Optional alias for the result column"),
        })
      )
      .optional()
      .describe("Aggregation operations to perform"),
    group_by: z
      .array(z.string())
      .optional()
      .describe("Columns to group by (required for grouped aggregations)"),
    order_by: z
      .object({
        column: z.string().describe("Column to sort by"),
        direction: z.enum(["asc", "desc"]).describe("Sort direction"),
      })
      .optional()
      .describe("Sort order for results"),
    limit: z
      .number()
      .int()
      .positive()
      .optional()
      .describe("Maximum number of rows to return"),
  },
  async (params) => {
    try {
      const result = queryDataHandler(params);
      return toContent(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(`Query failed: ${message}`);
    }
  }
);

// ── Tool: get_schema ──
server.tool(
  "get_schema",
  "Get the schema (column names, types, row counts) and sample data rows for a document. Returns up to 5 sample rows per sheet.",
  {
    document_id: z.string().describe("The document ID returned by import_excel"),
  },
  async ({ document_id }) => {
    try {
      const result = getSchemaHandler(document_id);
      return toContent(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(`Get schema failed: ${message}`);
    }
  }
);

// ── Tool: delete_document ──
server.tool(
  "delete_document",
  "Delete an imported Excel document, its physical file, and all associated row data.",
  {
    document_id: z.string().describe("The document ID to delete"),
  },
  async ({ document_id }) => {
    try {
      const result = deleteDocumentHandler(document_id);
      return toContent(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(`Delete failed: ${message}`);
    }
  }
);

// ── Start server via stdio transport ──
const transport = new StdioServerTransport();
await server.connect(transport);
