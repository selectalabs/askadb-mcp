# Security

## What the bridge does and does not do

- It talks only to the local pipe named in `~/.askadb/mcp.json`. It makes no network calls and has no dependencies.
- It never sees database passwords or connection details. AskaDB keeps them, encrypted by Windows.
- It proves a random key (from `~/.askadb/mcp.json`) to AskaDB. The file sits in your user folder, so other Windows users cannot read it. AskaDB writes a new key every time it starts and deletes the file when AI tools access is turned off.
- It may start AskaDB (the command in `mcp.json`) when a tool is called and AskaDB is closed. It never starts it just because your AI tool started.

## What AskaDB enforces

- Only data sources you shared are visible, at the level you chose (*Names only* or *Names + results*).
- Every query is one `SELECT` (see [`src/dbguard.js`](src/dbguard.js)), run in a read-only transaction that is always rolled back, with a 1,000-row and 30-second limit.
- Columns that hold passwords or tokens are hidden in results.
- Every tool call is listed in AskaDB > AI tools > Recent activity, on your PC only.

## Your part

With *Names + results*, the rows a query returns go to your AI tool and its provider. Share a source at that level only if you are allowed to. For sensitive data, use *Names only* or a local model.

## Reporting a vulnerability

Email **selectaai.support@gmail.com** with "AskaDB security" in the subject. Please do not open a public issue until it is fixed.
