# Yxcel

> Ask your Excel files anything, get answers + spreadsheets back.

Yxcel is an MCP (Model Context Protocol) server that turns Excel files into a queryable database. Import `.xlsx`/`.xls` files, then an AI agent can filter, aggregate, group, sort, and export results — all through structured tool calls.

## How it works

```
Excel file → import_excel → SQLite (auto-parsed)
                                  ↓
Agent asks → query_data → results + .xlsx export
```

## Tools

| Tool | Description |
|------|-------------|
| `import_excel` | Import an Excel file. Auto-detects headers, column types (text/number/date), and strips footer rows. |
| `list_documents` | List all imported files with metadata. |
| `get_schema` | Get column definitions and sample rows for a document. |
| `query_data` | Filter, aggregate, group, sort — results auto-exported to `.xlsx`. |
| `delete_document` | Remove a document and its data (cascade). |

## Setup

```bash
git clone <repo-url>
cd yxcel
npm install
npm run build
```

## MCP Configuration

Add to your MCP config (`mcp.json`):

```json
{
  "servers": {
    "yxcel": {
      "command": "npx",
      "args": ["tsx", "D:\\project\\yxcel\\src\\index.ts"],
      "type": "stdio",
      "enabled": true
    }
  }
}
```

## Development

```bash
npm run dev      # tsx watch (hot reload)
npm run build    # tsc → dist/
npm start        # run once
```

## Tech

- TypeScript ESM
- SQLite (better-sqlite3, WAL mode)
- MCP SDK (@modelcontextprotocol/sdk)
- Excel parsing (xlsx, smart header/type detection)

## License

MIT
