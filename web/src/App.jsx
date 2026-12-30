import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { api } from './lib/api.js';
import { AppShell } from './components/AppShell.jsx';
import { Toast } from './components/Toast.jsx';
import { LandingPage } from './pages/LandingPage.jsx';
import { ProfilesPage } from './pages/ProfilesPage.jsx';
import { OnboardingPage } from './pages/OnboardingPage.jsx';
import { TodayPage } from './pages/TodayPage.jsx';
import { TomorrowPage } from './pages/TomorrowPage.jsx';
import { ClosetPage } from './pages/ClosetPage.jsx';
import { YouPage } from './pages/YouPage.jsx';
import { LegalPage } from './pages/LegalPage.jsx';

const AuthPage = lazy(() => import('./pages/AuthPage.jsx').then((m) => ({ default: m.AuthPage })));
const CalendarPage = lazy(() => import('./pages/CalendarPage.jsx').then((m) => ({ default: m.CalendarPage })));
const CapturePage = lazy(() => import('./pages/CapturePage.jsx').then((m) => ({ default: m.CapturePage })));

const ACTIVE_KEY = 'dayrack_active_profile';

function PageLoader() {
  return (
    <div className="min-h-screen bg-[#eeecea] flex items-center justify-center text-[#1b2e44]">
      <span className="font-display text-[32px] animate-pulse">My Wardrobe</span>
    </div>
  );
}

export default function App() {
  const navigate = useNavigate();
  const [authLoaded, setAuthLoaded] = useState(false);
  const [user, setUser] = useState(null);
  const [profiles, setProfiles] = useState([]);
  const [activeProfileId, setActiveProfileId] = useState(() => localStorage.getItem(ACTIVE_KEY) || '');
  const [activeProfileDetail, setActiveProfileDetail] = useState(null);
  const [toast, setToast] = useState('');

  const showToast = useCallback((msg) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(''), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const applyAuth = useCallback((data) => {
    if (data?.authenticated) {
      setUser(data.user);
      const list = data.profiles || [];
      setProfiles(list);
      setActiveProfileId((prev) => {
        if (prev && list.some((p) => p.id === prev)) return prev;
        const firstId = list[0]?.id || '';
        if (firstId) localStorage.setItem(ACTIVE_KEY, firstId);
        else localStorage.removeItem(ACTIVE_KEY);
        return firstId;
      });
    } else {
      setUser(null);
      setProfiles([]);
      setActiveProfileDetail(null);
    }
  }, []);

  const refreshAuth = useCallback(async () => {
    try {
      const data = await api.me();
      applyAuth(data);
    } catch {
      applyAuth({ authenticated: false });
    } finally {
      setAuthLoaded(true);
    }
  }, [applyAuth]);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  useEffect(() => {
    if (!user || !activeProfileId) {
      setActiveProfileDetail(null);
      return undefined;
    }
    let cancelled = false;
    setActiveProfileDetail((prev) => (prev?.id === activeProfileId ? prev : null));
    api
      .getProfile(activeProfileId)
      .then((res) => {
        if (!cancelled) setActiveProfileDetail(res.profile);
      })
      .catch(() => {
        if (!cancelled) {
          setActiveProfileDetail(profiles.find((p) => p.id === activeProfileId) || null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [user, activeProfileId, profiles.length]);

  const handleSelectProfile = (id) => {
    if (id !== activeProfileId) {
      setActiveProfileDetail(null);
    }
    setActiveProfileId(id);
    localStorage.setItem(ACTIVE_KEY, id);
  };

  const handleProfileUpdated = (updated) => {
    setActiveProfileDetail(updated);
    setProfiles((prev) => prev.map((p) => (p.id === updated.id ? { ...p, ...updated } : p)));
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    localStorage.removeItem(ACTIVE_KEY);
    setUser(null);
    setProfiles([]);
    setActiveProfileId('');
    setActiveProfileDetail(null);
    navigate('/');
  };

  const currentProfile = activeProfileDetail?.id === activeProfileId ? activeProfileDetail : null;
  const renderProtected = (element) => {
    if (!user) return <Navigate to="/auth" replace />;
    if (!currentProfile) {
      return activeProfileId || profiles.length > 0 ? <PageLoader /> : <Navigate to="/profiles" replace />;
    }
    return element;
  };

  if (!authLoaded) {
    return <PageLoader />;
  }

  return (
    <>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route
            path="/"
            element={<LandingPage user={user} onAuthSuccess={applyAuth} onToast={showToast} />}
          />
          <Route
            path="/auth"
            element={<AuthPage onAuthSuccess={applyAuth} onToast={showToast} />}
          />
          <Route path="/privacy" element={<LegalPage type="privacy" />} />
          <Route path="/terms" element={<LegalPage type="terms" />} />
          <Route path="/capture/:token" element={<CapturePage />} />

          <Route
            path="/profiles"
            element={
              user ? (
                <ProfilesPage
                  profiles={profiles}
                  activeProfileId={activeProfileId}
                  onSelectProfile={handleSelectProfile}
                  onRefreshAuth={refreshAuth}
                  onLogout={handleLogout}
                />
              ) : (
                <Navigate to="/auth" replace />
              )
            }
          />

          <Route
            path="/onboarding"
            element={renderProtected(
              <OnboardingPage
                profile={currentProfile}
                onProfileUpdated={handleProfileUpdated}
                onToast={showToast}
              />
            )}
          />

          <Route
            path="/app"
            element={renderProtected(
              <AppShell profile={currentProfile}>
                <TodayPage profile={currentProfile} onToast={showToast} />
              </AppShell>
            )}
          />

          <Route
            path="/app/tomorrow"
            element={renderProtected(
              <AppShell profile={currentProfile}>
                <TomorrowPage profile={currentProfile} onToast={showToast} />
              </AppShell>
            )}
          />

          <Route
            path="/app/calendar"
            element={renderProtected(
              <AppShell profile={currentProfile}>
                <CalendarPage profile={currentProfile} onToast={showToast} />
              </AppShell>
            )}
          />

          <Route
            path="/app/closet"
            element={renderProtected(
              <AppShell profile={currentProfile}>
                <ClosetPage profile={currentProfile} onToast={showToast} />
              </AppShell>
            )}
          />

          <Route path="/app/stylist" element={<Navigate to="/app" replace />} />

          <Route
            path="/app/you"
            element={renderProtected(
              <AppShell profile={currentProfile}>
                <YouPage
                  profile={currentProfile}
                  onProfileUpdated={handleProfileUpdated}
                  onRefreshAuth={refreshAuth}
                  onLogout={handleLogout}
                  onToast={showToast}
                />
              </AppShell>
            )}
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>

      <Toast message={toast} onDismiss={() => setToast('')} />
    </>
  );
}
