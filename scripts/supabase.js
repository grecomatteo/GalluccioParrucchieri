#!/usr/bin/env node
// Lancia la CLI di Supabase installata nel progetto (versione bloccata in package.json)
// con la telemetria spenta, su Windows, macOS e Linux allo stesso modo.
// Uso: node scripts/supabase.js <argomenti della CLI>, oppure gli script npm "db:*".
'use strict';

const { spawnSync } = require('node:child_process');
const path = require('node:path');

const cli = path.join(
  path.dirname(require.resolve('supabase/package.json')),
  'dist',
  'supabase.js',
);

const result = spawnSync(process.execPath, [cli, ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: '1', DO_NOT_TRACK: '1' },
});

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
process.exit(result.status ?? 1);
