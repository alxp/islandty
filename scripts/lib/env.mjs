/**
 * Minimal .env reader for `npm run doctor`.
 *
 * Doctor must work even before `npm install`, so it cannot depend on dotenv.
 * This intentionally supports only the KEY=value / quoted-value syntax used
 * by sample.env; it is a diagnostic aid, not a dotenv replacement.
 */

import { existsSync, readFileSync } from 'node:fs';

export function parseEnv(text = '') {
  const values = {};

  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const match = trimmed.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) {
      continue;
    }

    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[match[1]] = value;
  }

  return values;
}

export function readEnvFile(filePath) {
  if (!existsSync(filePath)) {
    return null;
  }
  return parseEnv(readFileSync(filePath, 'utf8'));
}
