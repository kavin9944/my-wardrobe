import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Download, Smartphone, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api.js';
import { checkGoogleRedirectResult, sendPhoneOtp, signInWithGoogle } from '../lib/firebaseClient.js';
import { CompanionPair } from '../components/MascotAvatars.jsx';

function formatE164(countryCode, rawNumber) {
  const cc = countryCode.startsWith('+') ? countryCode : `+${countryCode.replace(/\D/g, '')}`;
  const digits = String(rawNumber || '').replace(/\D/g, '');
  if (!digits) return '';
  return `${cc}${digits}`;
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.83Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.11A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.29 14.3a7.2 7.2 0 0 1 0-4.6V6.59H1.28a12 12 0 0 0 0 10.82l4.01-3.11Z" />
      <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.6 4.58 1.79l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.59l4.01 3.11c.94-2.84 3.59-4.95 6.71-4.95Z" />
    </svg>
  );
}

export function AuthPage({ onAuthSuccess, onToast }) {
  const navigate = useNavigate();
  const [showPhone, setShowPhone] = useState(false);
  const [countryCode, setCountryCode] = useState('+91');
  const [phoneInput, setPhoneInput] = useState('');
  const [otp, setOtp] = useState('');
  const [name, setName] = useState('');
  const [step, setStep] = useState('phone'); // 'phone' | 'otp'
  const [confirmation, setConfirmation] = useState(null);
  const [fbConfig, setFbConfig] = useState({ loaded: false, configured: false });
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  const [isMobileAndroid, setIsMobileAndroid] = useState(false);
  const [apkStatus, setApkStatus] = useState({ checked: false, available: false });
  const [installPrompt, setInstallPrompt] = useState(null);
  const [apkNotice, setApkNotice] = useState('');

  useEffect(() => {
    let active = true;
    api.firebaseConfig()
      .then(async (cfg) => {
        if (!active) return;
        setFbConfig({ loaded: true, ...cfg });
        if (cfg?.configured) {
          try {
            const redirectToken = await checkGoogleRedirectResult(cfg);
            if (redirectToken && active) {
              setBusy(true);
              const res = await api.googleLogin({ idToken: redirectToken });
              await onAuthSuccess(res);
              onToast?.('Signed in with Google');
              navigate(res.isNewUser ? '/onboarding' : '/profiles');
            }
          } catch (err) {
            if (active) setError(err?.message || 'Google sign-in could not complete.');
          } finally {
            if (active) setBusy(false);
          }
        }
      })
      .catch(() => {
        if (active) setFbConfig({ loaded: true, configured: false });
      });
    return () => { active = false; };
  }, []);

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

  const handleGoogleSignIn = async () => {
    setError('');
    setInfo('');
    if (!fbConfig.configured) {
      setError('Firebase sign-in is not configured yet. Add the 4 FIREBASE_WEB_* variables in Render → Environment.');
      return;
    }
    setBusy(true);
    try {
      const { idToken, redirected } = await signInWithGoogle(fbConfig);
      if (redirected || !idToken) return;
      const res = await api.googleLogin({ idToken });
      await onAuthSuccess(res);
      onToast?.('Signed in with Google');
      navigate(res.isNewUser ? '/onboarding' : '/profiles');
    } catch (err) {
      const code = err?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setError('Google sign-in window was closed before finishing.');
      } else if (code === 'auth/operation-not-allowed') {
        setError('Enable Google sign-in in Firebase Console → Authentication → Sign-in method.');
      } else if (code === 'auth/unauthorized-domain') {
        setError('Add your domain (my-wardrobe-o7mk.onrender.com) in Firebase Console → Authentication → Authorized domains.');
      } else {
        setError(err?.message || 'Could not sign in with Google. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  };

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

  const handleSendOtp = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');

    const e164 = formatE164(countryCode, phoneInput);
    if (phoneInput.replace(/\D/g, '').length < 8) {
      setError('Please enter a valid mobile number.');
      return;
    }
    if (!fbConfig.configured) {
      setError('Firebase Phone Auth is not configured yet.');
      return;
    }

    setBusy(true);
    try {
      const result = await sendPhoneOtp(fbConfig, e164, 'recaptcha-container');
      setConfirmation(result);
      setStep('otp');
      setInfo(`OTP sent to ${e164}. Check your SMS messages.`);
    } catch (err) {
      const code = err?.code || '';
      if (code === 'auth/invalid-phone-number') {
        setError('Invalid mobile number format. Check country code and digits.');
      } else if (code === 'auth/too-many-requests') {
        setError('Too many OTP attempts. Please wait a few minutes and try again.');
      } else if (code === 'auth/operation-not-allowed') {
        const msg = String(err?.message || '');
        if (/region/i.test(msg)) {
          setError('SMS is not enabled for this country yet. Enable it in Firebase Console → Authentication → Settings → SMS region policy.');
        } else {
          setError(`Phone sign-in blocked by Firebase (${msg || code}).`);
        }
      } else if (code === 'auth/billing-not-enabled') {
        setError('Real SMS requires Firebase Blaze plan (or use a test phone number in Firebase Console).');
      } else if (code === 'auth/captcha-check-failed' || code === 'auth/unauthorized-domain') {
        setError('Add your domain (my-wardrobe-o7mk.onrender.com) in Firebase Console → Authentication → Settings → Authorized domains.');
      } else {
        setError(err?.message || 'Could not send OTP. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');

    const code = otp.replace(/\D/g, '');
    if (code.length !== 6) {
      setError('Please enter the 6-digit OTP code.');
      return;
    }
    if (!confirmation) {
      setStep('phone');
      setError('Session expired. Please request a new OTP.');
      return;
    }

    setBusy(true);
    try {
      const credential = await confirmation.confirm(code);
      const idToken = await credential.user.getIdToken();
      const res = await api.phoneLogin({ idToken, name: name.trim() || undefined });
      await onAuthSuccess(res);
      onToast?.('Mobile number verified');
      navigate(res.isNewUser ? '/onboarding' : '/profiles');
    } catch (err) {
      const errCode = err?.code || '';
      if (errCode === 'auth/invalid-verification-code') {
        setError('Incorrect OTP code. Please check your SMS and try again.');
      } else if (errCode === 'auth/code-expired') {
        setError('OTP expired. Tap "Change number" or resend a new code.');
      } else {
        setError(err?.message || 'Verification failed. Please try again.');
      }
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
          <h1 className="font-display text-[48px] md:text-[58px] leading-[1.02] text-[#1b2e44] mb-3">
            Sign in to My Wardrobe
          </h1>
          <p className="text-[15px] text-[#4f5d6d] mb-6 max-w-[44ch]">
            Sign in in one tap with Google — no password to remember, 100% free, and synced across your phone and laptop.
          </p>

          <div className="max-w-[380px] space-y-4">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={busy}
              className="w-full min-h-[48px] border border-[#1b2e44]/25 bg-white hover:bg-[#f7f6f2] text-[#1b2e44] font-medium text-[15px] inline-flex items-center justify-center gap-3 transition-colors"
            >
              <GoogleIcon />
              {busy ? 'Signing in...' : 'Continue with Google'}
            </button>

            {error && !showPhone && <p className="text-[13px] text-[#8f2d26]" role="alert">{error}</p>}
            {info && !showPhone && <p className="text-[13px] text-[#285943]" role="status">{info}</p>}

            <div className="pt-2">
              <button
                type="button"
                className="ed-link text-[13px] inline-flex items-center gap-1.5"
                onClick={() => { setShowPhone((v) => !v); setError(''); setInfo(''); }}
              >
                <Smartphone size={14} />
                {showPhone ? 'Hide mobile OTP option' : 'Or verify with mobile OTP'}
              </button>
            </div>
          </div>

          {showPhone && (
            <div className="mt-4 pt-4 border-t border-[#1b2e44]/12 max-w-[380px]">
              {step === 'phone' ? (
                <form onSubmit={handleSendOtp} className="space-y-4">
                  <div>
                    <label htmlFor="auth-phone" className="block text-[13px] text-[#4f5d6d] mb-1">Mobile number</label>
                    <div className="flex gap-2">
                      <select
                        aria-label="Country code"
                        className="ed-input w-[96px] shrink-0"
                        value={countryCode}
                        onChange={(e) => setCountryCode(e.target.value)}
                      >
                        <option value="+91">+91</option>
                        <option value="+1">+1</option>
                        <option value="+44">+44</option>
                        <option value="+61">+61</option>
                        <option value="+65">+65</option>
                        <option value="+971">+971</option>
                      </select>
                      <input
                        id="auth-phone"
                        type="tel"
                        inputMode="numeric"
                        className="ed-input flex-1"
                        value={phoneInput}
                        onChange={(e) => setPhoneInput(e.target.value)}
                        placeholder="98765 43210"
                        autoComplete="tel-national"
                        required
                      />
                    </div>
                  </div>

                  {error && <p className="text-[13px] text-[#8f2d26]" role="alert">{error}</p>}
                  {info && <p className="text-[13px] text-[#285943]" role="status">{info}</p>}

                  <button type="submit" className="btn-primary w-full inline-flex items-center justify-center gap-2" disabled={busy}>
                    <Smartphone size={16} />
                    {busy ? 'Sending OTP...' : 'Send OTP'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="space-y-4">
                  <div>
                    <label htmlFor="auth-otp" className="block text-[13px] text-[#4f5d6d] mb-1">6-digit OTP code</label>
                    <input
                      id="auth-otp"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      className="ed-input tracking-[0.28em] text-[18px] text-center"
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="123456"
                      autoComplete="one-time-code"
                      required
                    />
                  </div>

                  <div>
                    <label htmlFor="auth-name" className="block text-[13px] text-[#4f5d6d] mb-1">Your name (optional, for new accounts)</label>
                    <input
                      id="auth-name"
                      type="text"
                      className="ed-input"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Kavin"
                      autoComplete="name"
                    />
                  </div>

                  {error && <p className="text-[13px] text-[#8f2d26]" role="alert">{error}</p>}
                  {info && <p className="text-[13px] text-[#285943]" role="status">{info}</p>}

                  <button type="submit" className="btn-primary w-full inline-flex items-center justify-center gap-2" disabled={busy}>
                    <ShieldCheck size={16} />
                    {busy ? 'Verifying...' : 'Verify & Sign in'}
                  </button>

                  <div className="flex items-center justify-between text-[13px] pt-1">
                    <button
                      type="button"
                      className="ed-link"
                      onClick={() => { setStep('phone'); setOtp(''); setError(''); setInfo(''); }}
                    >
                      Change number
                    </button>
                    <button
                      type="button"
                      className="ed-link"
                      disabled={busy}
                      onClick={handleSendOtp}
                    >
                      Resend OTP
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          <div id="recaptcha-container" />

          <div className="mt-8 pt-6 border-t border-[#1b2e44]/12 max-w-[380px]">
            <p className="text-[13px] text-[#4f5d6d] mb-3">
              Want to explore immediately with two seeded profiles and 17 wardrobe pieces?
            </p>
            <button type="button" className="btn-secondary w-full" onClick={async () => {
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
            }} disabled={busy}>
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
            <p className="mt-6 text-[13px] text-[#4f5d6d]">
              Protected by Google Sign-In and HttpOnly sessions. Your closet stays private to your verified account.
            </p>
          </div>
        </aside>
      </main>
    </div>
  );
}
