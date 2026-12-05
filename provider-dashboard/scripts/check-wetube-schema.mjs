import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { spec } from '../lib/docs.mjs';
import lock from '../development/wetube-contract-lock.json' with { type: 'json' };

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, sortKeys(value[key])]));
}

export function checkSchema(document) {
  const digest = createHash('sha256').update(JSON.stringify(sortKeys(document))).digest('hex');
  if (digest !== lock.source_schema_sha256_sorted_json) throw new Error('SCHEMA_DRIFT');
  return digest;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  try {
    const source = checkSchema(spec());
    if (args.length === 1 && args[0] === '--source-only') {
      console.log(JSON.stringify({ source_schema_sha256: source }));
    } else if (args.length === 2 && args[0] === '--schema') {
      const input = readFileSync(args[1], 'utf8');
      let document;
      try { document = JSON.parse(input); } catch { throw new Error('INVALID_SCHEMA_JSON'); }
      const received = checkSchema(document);
      console.log(JSON.stringify({ source_schema_sha256: source, supplied_schema_sha256: received }));
    } else {
      throw new Error('Usage: node scripts/check-wetube-schema.mjs --source-only | --schema <json-file>');
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
