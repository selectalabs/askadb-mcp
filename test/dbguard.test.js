const test = require('node:test');
const assert = require('node:assert');
const { checkReadOnly } = require('../src/dbguard');

const ok = (sql) => assert.strictEqual(checkReadOnly(sql).ok, true, `should allow: ${sql}`);
const no = (sql) => assert.strictEqual(checkReadOnly(sql).ok, false, `should block: ${sql}`);

test('allows one SELECT or WITH query', () => {
  ok('SELECT * FROM Invoice');
  ok('select top (5) * from Sales.Customer;');
  ok('WITH x AS (SELECT 1 AS a) SELECT a FROM x');
  ok("SELECT 'DROP TABLE x' AS note");           // words inside strings are ignored
  ok('SELECT * FROM t /* DELETE FROM t */');     // and inside comments
  ok('SELECT [update] FROM t');                  // and inside quoted names
});

test('blocks anything that changes data', () => {
  no('UPDATE t SET a = 1');
  no('DELETE FROM t');
  no('INSERT INTO t VALUES (1)');
  no('DROP TABLE t');
  no('ALTER TABLE t ADD c int');
  no('CREATE TABLE t (a int)');
  no('TRUNCATE TABLE t');
  no('MERGE INTO t USING s ON 1=1 WHEN MATCHED THEN DELETE');
  no('SELECT * INTO copy FROM t');
  no("EXEC xp_cmdshell 'dir'");
  no('PRAGMA table_info(t)');
  no("ATTACH DATABASE 'x.db' AS x");
  no('SELECT 1; DELETE FROM t');
  no('-- hi\nDELETE FROM t');
  no('SELECT * FROM t WHERE a = 1 UNION ALL SELECT * FROM OPENROWSET(\'x\')');
  no('SELECT xp_cmdshell');
});

test('blocks empty, broken and oversized queries', () => {
  no('');
  no('   ;  ');
  no("SELECT 'unfinished");
  no('SELECT 1 /* unfinished');
  no('SELECT ' + 'a,'.repeat(11000) + 'b FROM t');
});
