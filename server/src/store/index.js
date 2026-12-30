// Data store abstraction. Supports SQLite (local dev / tests, hermetic) and
// Firebase Cloud Firestore (production on Render, persistent across restarts).
//
// Backend selection (DB_BACKEND):
//   sqlite   - always use node:sqlite
//   firestore - always use Firestore (requires credentials)
//   auto     (default) - Firestore when FIREBASE_CREDENTIALS_JSON is set or
//                        server/serviceAccountKey.json exists, else SQLite.
//
// Credentials:
//   FIREBASE_CREDENTIALS_JSON env var (raw JSON, \n may be literal or escaped)
//   or local server/serviceAccountKey.json (never committed - see .gitignore)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { config } from '../config.js';
import { formatProfile, formatGarment, safeJsonParse } from '../db.js';
import { makeSqliteStore } from './sqlite.js';
import { makeFirestoreStore } from './firestore.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVICE_KEY_PATH = path.resolve(__dirname, '..', '..', '..', 'serviceAccountKey.json');

let _store = null;
let _backend = null;

export function resolveBackend() {
  const forced = String(process.env.DB_BACKEND || 'auto').toLowerCase();
  if (forced === 'sqlite') return 'sqlite';
  if (forced === 'firestore') return 'firestore';
  // auto
  if (process.env.FIREBASE_CREDENTIALS_JSON && process.env.FIREBASE_CREDENTIALS_JSON.trim()) {
    return 'firestore';
  }
  try {
    if (fs.existsSync(SERVICE_KEY_PATH)) return 'firestore';
  } catch {
    // ignore - fall through to sqlite
  }
  return 'sqlite';
}

export function getStore() {
  if (_store) return _store;
  const backend = resolveBackend();
  _backend = backend;
  if (backend === 'firestore') {
    _store = makeFirestoreStore();
  } else {
    _store = makeSqliteStore();
  }
  return _store;
}

export function getBackend() {
  if (!_backend) getStore();
  return _backend;
}

export function resetStoreHandle() {
  _store = null;
  _backend = null;
}

// Pure row formatters (work on plain objects, backend-agnostic).
export { formatProfile, formatGarment, safeJsonParse };
