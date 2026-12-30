import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { config } from './config.js';
import { getStore, getBackend, resetStoreHandle } from './store/index.js';
import { ensureDemoAccount, ensureDemoComfortSeed, ensureDemoFormalSeed } from './seed.js';
import authRoutes from './routes/auth.js';
import profileRoutes from './routes/profiles.js';
import wardrobeRoutes from './routes/wardrobe.js';
import outfitRoutes from './routes/outfits.js';
import stylistRoutes from './routes/stylist.js';
import integrationRoutes from './routes/integrations.js';
import exportRoutes from './routes/export.js';
import { captureSessionRoutes, capturePublicRoutes } from './routes/capture.js';
import { getLanAddresses } from './network.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      crossOriginOpenerPolicy: config.cookieSecure ? { policy: 'same-origin' } : false,
      contentSecurityPolicy: false,
    })
  );
  app.use(
    cors((req, cb) => {
      const origin = req.headers.origin;
      if (!origin) return cb(null, { origin: true, credentials: true });

      const allowed = new Set([
        config.clientOrigin,
        `http://localhost:${config.port}`,
        `http://127.0.0.1:${config.port}`,
        'http://localhost:5173',
        'http://127.0.0.1:5173',
      ]);
      const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
      const host = String(req.headers.host || '').trim();
      const sameOriginHttp = host ? `http://${host}` : '';
      const sameOriginHttps = host ? `https://${host}` : '';
      const sameOriginForwarded = host && forwardedProto ? `${forwardedProto}://${host}` : '';

      if (
        allowed.has(origin) ||
        origin === sameOriginHttp ||
        origin === sameOriginHttps ||
        (sameOriginForwarded && origin === sameOriginForwarded)
      ) {
        return cb(null, { origin: true, credentials: true });
      }
      return cb(null, { origin: false });
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '12mb' }));

  // Health check
  app.get('/api/health', async (_req, res) => {
    const backend = getBackend();
    let images = 'local';
    try {
      const { isCloudinaryConfigured } = await import('./services/cloudinary.js');
      if (isCloudinaryConfigured()) images = 'cloudinary';
    } catch {
      // ignore
    }
    res.json({ status: 'ok', service: 'dayrack-api', storage: backend, images, timestamp: new Date().toISOString() });
  });

  // Android APK status check (prevents frontend from triggering a broken 0.11 KB download when APK is not uploaded yet)
  app.get('/api/apk-status', (_req, res) => {
    const externalUrl = String(process.env.APK_DOWNLOAD_URL || '').trim();
    if (/^https?:\/\//i.test(externalUrl)) {
      return res.json({ available: true, mode: 'external' });
    }
    const downloadsDir = path.resolve(config.rootDir, 'server/downloads');
    const apkPath = path.resolve(downloadsDir, 'my-wardrobe.apk');
    const exists = apkPath.startsWith(downloadsDir) && fs.existsSync(apkPath);
    return res.json({ available: exists, mode: exists ? 'local' : 'missing' });
  });

  // Android APK download endpoint (serves local server/downloads/my-wardrobe.apk or redirects to APK_DOWNLOAD_URL)
  app.get('/download-apk', (_req, res) => {
    const externalUrl = String(process.env.APK_DOWNLOAD_URL || '').trim();
    if (/^https?:\/\//i.test(externalUrl)) {
      return res.redirect(302, externalUrl);
    }
    const downloadsDir = path.resolve(config.rootDir, 'server/downloads');
    const apkPath = path.resolve(downloadsDir, 'my-wardrobe.apk');
    if (apkPath.startsWith(downloadsDir) && fs.existsSync(apkPath)) {
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', 'attachment; filename="my-wardrobe.apk"');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.sendFile(apkPath);
    }
    return res.status(404).json({
      error: 'Android APK not uploaded yet. Place my-wardrobe.apk in server/downloads/ or set APK_DOWNLOAD_URL.',
    });
  });

  // Assetlinks for Android TWA / PWABuilder APK signature verification
  app.get('/.well-known/assetlinks.json', async (_req, res) => {
    const fingerprint = String(process.env.ANDROID_APP_LINK_FINGERPRINT || '').trim();
    const packageName = String(process.env.ANDROID_APP_PACKAGE_NAME || 'com.mywardrobe.app').trim();
    if (!fingerprint) {
      return res.status(204).end();
    }
    res.json([{
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: packageName,
        sha256_cert_fingerprints: [fingerprint],
      },
    }]);
  });

  // Safe uploaded assets serving
  app.use(
    '/uploads',
    express.static(config.uploadsDir, {
      fallthrough: false,
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=86400');
      },
    })
  );

  // REST API routes
  app.use('/api/auth', authRoutes);
  app.use('/api/profiles', profileRoutes);
  app.use('/api/profiles', wardrobeRoutes);
  app.use('/api/profiles', outfitRoutes);
  app.use('/api/profiles', stylistRoutes);
  app.use('/api/profiles', integrationRoutes);
  app.use('/api/profiles', exportRoutes);
  app.use('/api/capture-sessions', captureSessionRoutes);
  app.use('/api/capture', capturePublicRoutes);

  // 404 for unknown API paths
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Serve built React frontend in production if present
  if (fs.existsSync(config.webDistDir)) {
    app.use(
      express.static(config.webDistDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('sw.js')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (filePath.endsWith('.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
          }
        },
      })
    );
    app.get(/^(?!\/api|\/uploads).*/, (_req, res) => {
      res.sendFile(path.join(config.webDistDir, 'index.html'));
    });
  }

  // Central error handler (never leaks stack traces)
  app.use((err, _req, res, _next) => {
    if (err?.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Uploaded file is too large (max 8 MB).' });
    }
    if (err?.status === 404) {
      return res.status(404).json({ error: 'File not found.' });
    }
    console.error('[dayrack]', err?.message || err);
    return res.status(500).json({ error: 'Something went wrong on our server. Please try again.' });
  });

  return app;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));

if (isMain) {
  (async () => {
    const store = getStore();
    if (config.enableDemoAccount) {
      const userId = await ensureDemoAccount(store);
      await ensureDemoFormalSeed(store);
      await ensureDemoComfortSeed(store);
      console.log(`Demo account ensured: ${userId} (${getStore().backend} backend)`);
    }
    const app = createApp();
    app.listen(config.port, '0.0.0.0', () => {
      const lans = getLanAddresses(config.port);
      console.log(`My Wardrobe server listening on http://localhost:${config.port}`);
      if (lans.length > 0) {
        console.log(`My Wardrobe LAN URL (same Wi-Fi): ${lans[0].baseUrl}`);
      }
    });
  })().catch((err) => {
    console.error('[dayrack] startup failed:', err);
    process.exit(1);
  });
}
