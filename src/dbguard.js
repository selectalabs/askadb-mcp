// Read-only guard for "Ask your data".
// The real protection is a read-only database user and a transaction that is always rolled back
// (see dbconn.js). This check stops anything that is not one plain SELECT before it reaches the server.

const FORBIDDEN = [
  'INSERT', 'UPDATE', 'DELETE', 'MERGE', 'UPSERT', 'DROP', 'ALTER', 'CREATE', 'TRUNCATE', 'RENAME',
  'EXEC', 'EXECUTE', 'CALL', 'GRANT', 'REVOKE', 'DENY', 'BACKUP', 'RESTORE', 'DBCC', 'SHUTDOWN', 'KILL',
  'DECLARE', 'SET', 'USE', 'OPENROWSET', 'OPENQUERY', 'OPENDATASOURCE', 'OPENXML', 'BULK', 'WAITFOR',
  'RECONFIGURE', 'INTO', 'LOCK', 'COMMIT', 'ROLLBACK', 'SAVEPOINT', 'COPY', 'VACUUM', 'ATTACH', 'DETACH', 'PRAGMA',
];

// Replace comments, string literals and quoted identifiers with blanks, so words inside them are ignored.
function mask(sql) {
  let out = '';
  let i = 0;
  const n = sql.length;
  while (i < n) {
    const c = sql[i];
    const d = sql[i + 1];
    if (c === '-' && d === '-') { while (i < n && sql[i] !== '\n') i++; out += ' '; continue; }
    if (c === '/' && d === '*') {
      const end = sql.indexOf('*/', i + 2);
      if (end < 0) return { error: 'An unfinished /* comment */.' };
      i = end + 2; out += ' '; continue;
    }
    if (c === "'" || c === '"' || c === '`' || c === '[') {
      const close = c === '[' ? ']' : c;
      let j = i + 1;
      while (j < n) {
        if (sql[j] === close) {
          if (sql[j + 1] === close) { j += 2; continue; } // escaped '' or ]] or ""
          break;
        }
        j++;
      }
      if (j >= n) return { error: 'An unfinished quote in the query.' };
      out += c === "'" ? "''" : 'X';
      i = j + 1; continue;
    }
    out += c;
    i++;
  }
  return { masked: out };
}

// Returns { ok: true, sql } with trailing semicolons removed, or { ok: false, reason }.
function checkReadOnly(input) {
  const sql = String(input || '').trim().replace(/;+\s*$/, '').trim();
  if (!sql) return { ok: false, reason: 'The query is empty.' };
  if (sql.length > 20000) return { ok: false, reason: 'The query is too long.' };
  const m = mask(sql);
  if (m.error) return { ok: false, reason: m.error };
  const masked = m.masked;
  if (masked.includes(';')) return { ok: false, reason: 'Only one statement is allowed.' };
  const first = (masked.trim().match(/^[A-Za-z]+/) || [''])[0].toUpperCase();
  if (first !== 'SELECT' && first !== 'WITH') return { ok: false, reason: 'Only SELECT queries are allowed.' };
  const words = new Set((masked.toUpperCase().match(/[A-Z_][A-Z0-9_]*/g) || []));
  const bad = FORBIDDEN.find((w) => words.has(w));
  if (bad) return { ok: false, reason: `"${bad}" is not allowed. AskaDB only reads data.` };
  if (/\b(XP|SP)_[A-Z0-9_]+/i.test(masked)) return { ok: false, reason: 'System procedures are not allowed.' };
  return { ok: true, sql };
}

module.exports = { checkReadOnly, mask };
