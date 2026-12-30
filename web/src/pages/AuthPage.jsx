import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Download } from 'lucide-react';
import { api } from '../lib/api.js';
import { CompanionPair } from '../components/MascotAvatars.jsx';

export function AuthPage({ onAuthSuccess, onToast }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'reset'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetKey, setResetKey] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [isMobileAndroid, setIsMobileAndroid] = useState(false);
  const [apkStatus, setApkStatus] = useState({ checked: false, available: false });
  const [installPrompt, setInstallPrompt] = useState(null);
  const [apkNotice, setApkNotice] = useState('');

  useEffect(() => {
    if (typeof navigator === 'undefined') return undefined;
    const ua = navigator.userAgent || '';
    const isAndroidOrMobile = /Android/i.test(ua) || (/Mobile/i.test(ua) && !/iPhone|iPad|iPod/i.test(ua));
    setIsMobileAndroid(isAndroidOrMobile);

    const onBeforeInstall = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    if (isAndroidOrMobile) {
      fetch('/api/apk-status')
        .then((r) => r.json())
        .then((data) => setApkStatus({ checked: true, available: Boolean(data?.available) }))
        .catch(() => setApkStatus({ checked: true, available: false }));
    }

    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    setApkNotice('');
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice?.outcome === 'accepted') {
        setInstallPrompt(null);
        onToast?.('Installing My Wardrobe…');
      }
    } catch {
      setApkNotice('Tap Chrome menu (⋮) → Install app / Add to Home screen.');
    }
  };

  const handleDownloadApk = async (e) => {
    e.preventDefault();
    setApkNotice('');
    try {
      const res = await fetch('/api/apk-status');
      const data = await res.json().catch(() => ({ available: false }));
      if (!data?.available) {
        setApkStatus({ checked: true, available: false });
        return;
      }
      setApkStatus({ checked: true, available: true });
      window.location.href = '/download-apk';
    } catch {
      setApkNotice('Could not reach the server to download the APK.');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      let res;
      if (mode === 'login') {
        res = await api.login({ email, password });
      } else if (mode === 'reset') {
        res = await api.resetPassword({ email, resetKey, newPassword: password });
        onToast?.('Password reset — signed in');
      } else {
        res = await api.register({ email, password, name: name.trim() || undefined });
      }
      await onAuthSuccess(res);
      if (mode === 'register') {
        navigate('/onboarding');
      } else {
        navigate('/profiles');
      }
    } catch (err) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDemo = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await api.demo();
      await onAuthSuccess(res);
      onToast?.('Loaded demo household');
      navigate('/app');
    } catch (err) {
      setError(err.message || 'Could not load demo workspace.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#eeecea] text-[#1b2e44] flex flex-col">
      <header className="w-full max-w-[1040px] mx-auto px-6 md:px-10 pt-6 pb-2 flex items-center justify-between">
        <Link to="/" className="font-display text-[26px] leading-none text-[#1b2e44]">
          My Wardrobe
        </Link>
        <Link to="/" className="ed-link text-[14px]">Back to overview</Link>
      </header>

      <main className="flex-1 w-full max-w-[960px] mx-auto px-6 md:px-10 py-10 grid grid-cols-1 md:grid-cols-12 gap-12 items-start">
        <section className="md:col-span-6">
          <h1 className="font-display text-[52px] md:text-[60px] leading-[1.02] text-[#1b2e44] mb-3">
            {mode === 'login' ? 'Sign in to My Wardrobe' : mode === 'reset' ? 'Reset your password' : 'Create your household'}
          </h1>
          <p className="text-[15px] text-[#4f5d6d] mb-6 max-w-[44ch]">
            {mode === 'reset'
              ? 'Enter your email, reset key (ADMIN_RESET_KEY), and a new password to regain access.'
              : 'Keep your closet, sizes, saved memories, and daily outfits synced privately in one workspace.'}
          </p>

          <div className="flex gap-2 mb-6" role="tablist" aria-label="Account mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className="ed-chip"
              data-active={mode === 'login'}
              onClick={() => { setMode('login'); setError(''); }}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className="ed-chip"
              data-active={mode === 'register'}
              onClick={() => { setMode('register'); setError(''); }}
            >
              Create account
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'reset'}
              className="ed-chip"
              data-active={mode === 'reset'}
              onClick={() => { setMode('reset'); setError(''); }}
            >
              Reset password
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 max-w-[380px]">
            {mode === 'register' && (
              <div>
                <label htmlFor="auth-name" className="block text-[13px] text-[#4f5d6d] mb-1">Your name</label>
                <input
                  id="auth-name"
                  type="text"
                  className="ed-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aarav"
                  autoComplete="name"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-[13px] text-[#4f5d6d] mb-1">Email</label>
              <input
                id="auth-email"
                type="email"
                className="ed-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@domain.com"
                autoComplete="email"
                required
              />
            </div>

            {mode === 'reset' && (
              <div>
                <label htmlFor="auth-reset-key" className="block text-[13px] text-[#4f5d6d] mb-1">Reset key</label>
                <input
                  id="auth-reset-key"
                  type="password"
                  className="ed-input"
                  value={resetKey}
                  onChange={(e) => setResetKey(e.target.value)}
                  placeholder="Your ADMIN_RESET_KEY"
                  autoComplete="off"
                  required
                />
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="auth-pass" className="block text-[13px] text-[#4f5d6d]">
                  {mode === 'reset' ? 'New password' : 'Password'}
                </label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => { setMode('reset'); setError(''); }}
                    className="ed-link text-[12px]"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <input
                id="auth-pass"
                type="password"
                className="ed-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'login' ? 'Your password' : 'At least 8 characters'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                minLength={mode === 'login' ? 1 : 8}
                required
              />
            </div>

            {error && <p className="text-[13px] text-[#8f2d26]" role="alert">{error}</p>}

            <button type="submit" className="btn-primary w-full" disabled={busy}>
              {busy ? 'Please wait...' : mode === 'login' ? 'Sign in' : mode === 'reset' ? 'Reset password & sign in' : 'Create account'}
            </button>
          </form>

          <div className="mt-8 pt-6 border-t border-[#1b2e44]/12 max-w-[380px]">
            <p className="text-[13px] text-[#4f5d6d] mb-3">
              Want to explore immediately with two seeded profiles and 17 wardrobe pieces?
            </p>
            <button type="button" className="btn-secondary w-full" onClick={handleDemo} disabled={busy}>
              Open demo workspace
            </button>
          </div>

          {isMobileAndroid && (apkStatus.available || installPrompt) && (
            <div className="md:hidden mt-5 pt-5 border-t border-[#1b2e44]/12 max-w-[380px]">
              {apkStatus.available ? (
                <>
                  <button
                    type="button"
                    onClick={handleDownloadApk}
                    className="btn-secondary w-full min-h-[44px] inline-flex items-center justify-center gap-2 text-[14px]"
                  >
                    <Download size={16} />
                    Download as App (APK)
                  </button>
                  <p className="mt-2 text-[12px] text-[#4f5d6d] text-center">
                    Android only — allow &lsquo;Install from unknown sources&rsquo; if prompted.
                  </p>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleInstallPwa}
                    className="btn-primary w-full min-h-[44px] inline-flex items-center justify-center gap-2 text-[14px]"
                  >
                    <Download size={16} />
                    Install My Wardrobe App
                  </button>
                  <p className="mt-2 text-[12px] text-[#4f5d6d] text-center">
                    Adds My Wardrobe to your home screen for full-screen access.
                  </p>
                </>
              )}
              {apkNotice && (
                <p className="mt-2 text-[12px] text-[#8f2d26] text-center" role="status">
                  {apkNotice}
                </p>
              )}
            </div>
          )}

          {isMobileAndroid && apkStatus.checked && !apkStatus.available && !installPrompt && (
            <p className="md:hidden mt-4 text-[12px] text-[#4f5d6d] text-center max-w-[380px]">
              To install on your phone: tap Chrome menu (⋮) → <strong>Install app</strong> or <strong>Add to Home screen</strong>.
            </p>
          )}
        </section>

        <aside className="md:col-span-6 flex flex-col items-center justify-center pt-6 md:pt-16">
          <div className="w-full max-w-[380px] border border-[#1b2e44]/12 bg-[#f4f2ee] p-8 text-center">
            <CompanionPair pose="wave" size={96} speechLeft="Hey welcome!" />
            <p className="mt-5 text-[14px] text-[#4f5d6d]">
              Passwords are salted and hashed with scrypt. Sessions run over HttpOnly cookies. Bring your own AI key or use the built-in stylist engine free.
            </p>
          </div>
        </aside>
      </main>
    </div>
  );
}
