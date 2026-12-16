# AskaDB MCP

Let **Claude, Cursor, Codex, VS Code, JetBrains, Windsurf** and any other MCP client read your databases through [AskaDB](https://selectalabs.github.io/askadb/) — **read-only**, on your own PC, without ever seeing a database password.

```
AI tool  ──stdio──▶  askadb-mcp (this bridge)  ──local pipe + key──▶  AskaDB app  ──read-only──▶  your database
```

- **Read-only by design.** Every query is one `SELECT`, checked before it runs, inside a transaction that is always rolled back, with a 1,000-row and 30-second limit.
- **You choose what each source shares.** In AskaDB > AI tools, every data source starts at *Off*. Pick *Names only* (table and column names) or *Names + results* (read-only queries).
- **Stays on your PC.** No cloud, no network port. The bridge talks to the AskaDB app through a local pipe; a random key in your user folder means only your own programs can connect.
- **You see every call.** AskaDB lists each tool call: which AI tool, which source, how many rows, and the SQL.
- **No dependencies.** One file, Node.js built-ins only. Read it: [`src/bridge.js`](src/bridge.js).

Works with SQL Server, PostgreSQL, MySQL, Oracle, SQLite, Excel and CSV — and knows Odoo databases.

[![AskaDB MCP server on Glama](https://glama.ai/mcp/servers/selectalabs/askadb-mcp/badges/score.svg)](https://glama.ai/mcp/servers/selectalabs/askadb-mcp)

On [Glama](https://glama.ai/mcp/servers/selectalabs/askadb-mcp) you can browse the server's tools, check its quality score, and try it with the [MCP Inspector](https://glama.ai/mcp/inspector).

## Requirements

1. [AskaDB](https://apps.microsoft.com/detail/9N9RGB8ZRK8N) on Windows (free).
2. In AskaDB, click **AI tools**, turn it on, and share at least one data source.
3. Node.js 18 or newer (Claude Desktop brings its own).

The easiest way is the **AI tools** window in AskaDB: one click for Claude Desktop, Cursor, VS Code and Codex. The setups below do the same by hand.

## Setup

**Claude Code**

```
claude mcp add --scope user askadb -- npx -y askadb-mcp
```

**Cursor, Windsurf, Claude Desktop and most other clients** (`mcpServers` JSON)

```json
{
  "mcpServers": {
    "askadb": { "command": "npx", "args": ["-y", "askadb-mcp"] }
  }
}
```

**VS Code** (`.vscode/mcp.json` or user settings)

```json
{
  "servers": {
    "askadb": { "type": "stdio", "command": "npx", "args": ["-y", "askadb-mcp"] }
  }
}
```

**Codex** (`~/.codex/config.toml`)

```toml
[mcp_servers.askadb]
command = "npx"
args = ["-y", "askadb-mcp"]
```

**JetBrains** (IntelliJ IDEA, PyCharm, DataGrip, Rider ...): Settings > Tools > AI Assistant > Model Context Protocol (MCP) > Add > STDIO, and paste the `mcpServers` JSON above.

## Tools

| Tool | What it does | Needs |
| --- | --- | --- |
| `list_data_sources` | The sources you shared, their SQL dialect and access level | Names only |
| `get_schema` | Tables, columns, types, keys, and known rules (for example Odoo) | Names only |
| `run_query` | Runs one read-only `SELECT` and returns the rows as CSV | Names + results (AskaDB Pro) |
| `list_saved_questions` | Questions you saved in AskaDB, with their SQL | Names only |
| `run_saved_question` | Runs a saved question, read-only | Names + results (AskaDB Pro) |

Table and column names are free. Running queries from AI tools is part of AskaDB Pro (14-day free trial).

## How it works

1. Your AI tool starts `askadb-mcp` and speaks MCP over stdin/stdout.
2. The bridge reads `~/.askadb/mcp.json` (written by AskaDB when AI tools access is on): the local pipe name and a random key.
3. It connects to the pipe, proves the key, and passes MCP messages through. AskaDB does the work and applies your choices.
4. If AskaDB is closed, the first tool call starts it in the background. Starting your AI tool alone never starts AskaDB.
5. If AI tools access is off, the bridge answers with one `askadb_status` tool that explains how to turn it on.

## Security

See [SECURITY.md](SECURITY.md) and [selectalabs.github.io/askadb/security](https://selectalabs.github.io/askadb/security/). The read-only checker AskaDB uses is in [`src/dbguard.js`](src/dbguard.js) with its tests.

## License

MIT © Selecta Labs. AskaDB itself is a separate, free Windows app with an optional Pro plan.
