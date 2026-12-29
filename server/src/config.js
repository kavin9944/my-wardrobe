import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');
dotenv.config({ path: path.join(rootDir, '.env') });

const dataDir = path.resolve(rootDir, 'server/data');
fs.mkdirSync(dataDir, { recursive: true });

// Load or persist a stable dev secret if DAYRACK_SECRET is not provided in env
function resolveSecret() {
  if (process.env.DAYRACK_SECRET && process.env.DAYRACK_SECRET.length >= 24) {
    return process.env.DAYRACK_SECRET;
  }
  const secretFile = path.join(dataDir, '.local_secret');
  if (fs.existsSync(secretFile)) {
    const saved = fs.readFileSync(secretFile, 'utf8').trim();
    if (saved.length >= 32) return saved;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(secretFile, generated, { mode: 0o600 });
  return generated;
}

export const config = {
  rootDir,
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  secret: resolveSecret(),
  dbPath: process.env.DATABASE_PATH
    ? path.resolve(rootDir, process.env.DATABASE_PATH)
    : path.join(dataDir, 'dayrack.sqlite'),
  uploadsDir: process.env.UPLOADS_DIR
    ? path.resolve(rootDir, process.env.UPLOADS_DIR)
    : path.resolve(rootDir, 'server/uploads'),
  webDistDir: path.resolve(rootDir, 'web/dist'),
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  enableDemoAccount: process.env.ENABLE_DEMO_ACCOUNT !== 'false',
  sessionDays: 30,
  maxUploadBytes: 8 * 1024 * 1024, // 8 MB
};

fs.mkdirSync(config.uploadsDir, { recursive: true });
fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
