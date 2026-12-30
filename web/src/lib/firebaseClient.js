import { initializeApp, getApps } from 'firebase/app';
import { getAuth, RecaptchaVerifier, signInWithPhoneNumber } from 'firebase/auth';

let _auth = null;

export function getFirebaseAuth(webConfig) {
  if (_auth) return _auth;
  const app = getApps().length
    ? getApps()[0]
    : initializeApp({
        apiKey: webConfig.apiKey,
        authDomain: webConfig.authDomain,
        projectId: webConfig.projectId,
        appId: webConfig.appId,
      });
  _auth = getAuth(app);
  return _auth;
}

export function createRecaptcha(auth, containerId) {
  if (typeof window === 'undefined') return null;
  if (window.__myWardrobeRecaptcha) {
    try {
      window.__myWardrobeRecaptcha.clear();
    } catch {
      // ignore stale verifier
    }
    window.__myWardrobeRecaptcha = null;
  }
  const verifier = new RecaptchaVerifier(auth, containerId, {
    size: 'invisible',
  });
  window.__myWardrobeRecaptcha = verifier;
  return verifier;
}

export async function sendPhoneOtp(webConfig, phoneE164, containerId) {
  const auth = getFirebaseAuth(webConfig);
  const verifier = createRecaptcha(auth, containerId);
  const confirmation = await signInWithPhoneNumber(auth, phoneE164, verifier);
  return confirmation;
}
