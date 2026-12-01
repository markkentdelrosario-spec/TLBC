import { lazy, Suspense, useEffect, useRef } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import ProtectedRoute from './components/auth/ProtectedRoute';
import { AuthProvider, getRoleHomePath, useAuth } from './context/AuthContext';
import { apiBaseUrl } from './config/api';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import DashboardLoadingScreen from './components/shared/DashboardLoadingScreen';

const AdminUserManagementDashboard = lazy(() =>
  import('./components/admin/AdminUserManagementDashboard')
);
const BeneficiaryDashboard = lazy(() =>
  import('./components/beneficiary/BeneficiaryDashboard')
);
const LifeCoachQrScanner = lazy(() =>
  import('./components/lifecoach/LifeCoachQrScanner')
);
const KspCustomEvents = lazy(() =>
  import('./components/lifecoach/KspCustomEvents')
);
const PastorDashboard = lazy(() => import('./components/pastor/PastorDashboard'));
const FullLeaderboardsPage = lazy(() =>
  import('./components/attendance/FullLeaderboardsPage')
);
const LandingPage = lazy(() => import('./pages/LandingPage'));
const Login = lazy(() => import('./pages/Login'));
const PublicEventsPage = lazy(() => import('./pages/PublicEventsPage'));
const PublicMinistriesPage = lazy(() => import('./pages/PublicMinistriesPage'));

const DASHBOARD_ROUTE_PREFIXES = [
  '/admin',
  '/beneficiary',
  '/dashboard',
  '/leaderboards',
  '/member',
  '/pastor',
  '/profile',
  '/scanner',
];

function isDashboardRoute(pathname) {
  return DASHBOARD_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) {
    return <DashboardLoadingScreen />;
  }
  return <Navigate to={getRoleHomePath(user?.role)} replace />;
}

function BackgroundMusic() {
  const audioRef = useRef(null);
  const { pathname } = useLocation();

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return undefined;

    let active = true;
    const interactionEvents = ['click', 'touchstart', 'keydown'];
    const removeInteractionListeners = () => {
      interactionEvents.forEach((eventName) => {
        document.removeEventListener(eventName, playAfterInteraction);
      });
    };
    const playAfterInteraction = () => {
      removeInteractionListeners();
      audio.play()
        .then(() => {
          if (!active && isDashboardRoute(window.location.pathname)) audio.pause();
        })
        .catch((error) => {
          if (active) console.error('Background music could not be played.', error);
        });
    };

    let fadeInterval;
    if (isDashboardRoute(pathname)) {
      removeInteractionListeners();
      if (audio.paused || audio.volume <= 0) {
        audio.pause();
        audio.volume = 0.2;
      } else {
        const startingVolume = audio.volume;
        const fadeDuration = 1500;
        const fadeStartedAt = Date.now();
        fadeInterval = window.setInterval(() => {
          const progress = Math.min((Date.now() - fadeStartedAt) / fadeDuration, 1);
          audio.volume = startingVolume * (1 - progress);
          if (progress === 1) {
            window.clearInterval(fadeInterval);
            audio.pause();
            audio.volume = 0.2;
          }
        }, 50);
      }
    } else {
      audio.volume = 0.2;
      if (audio.paused) {
        audio.play()
          .then(() => {
            if (!active && isDashboardRoute(window.location.pathname)) audio.pause();
          })
          .catch((error) => {
            if (!active) return;
            if (error?.name !== 'NotAllowedError') {
              console.error('Background music could not be played.', error);
              return;
            }
            interactionEvents.forEach((eventName) => {
              document.addEventListener(eventName, playAfterInteraction, { once: true });
            });
          });
      }
    }

    return () => {
      active = false;
      window.clearInterval(fadeInterval);
      removeInteractionListeners();
    };
  }, [pathname]);

  return (
    <audio
      ref={audioRef}
      src="/audio/Soundtrack.mp3"
      loop
      preload="auto"
      aria-hidden="true"
      tabIndex="-1"
    />
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ThemeProvider>
        <ToastProvider>
          <BrowserRouter>
            <BackgroundMusic />
            <Suspense
              fallback={
                <main className="flex min-h-screen items-center justify-center">
                  <p role="status">Loading page…</p>
                </main>
              }
            >
            <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/events" element={<PublicEventsPage />} />
            <Route path="/ministries" element={<PublicMinistriesPage />} />
            <Route path="/login" element={<Login />} />
            <Route element={<ProtectedRoute allowedRoles={['member']} requiredDesignation="LIFE COACH" />}>
              <Route
                path="/scanner"
                element={
                  <DashboardWithToken>
                    {(getIdToken) => (
                      <LifeCoachQrScanner
                        getIdToken={getIdToken}
                        apiBaseUrl={apiBaseUrl}
                      />
                    )}
                  </DashboardWithToken>
                }
              />
              <Route
                path="/scanner/custom-events"
                element={
                  <DashboardWithToken>
                    {(getIdToken) => (
                      <KspCustomEvents
                        getIdToken={getIdToken}
                        apiBaseUrl={apiBaseUrl}
                      />
                    )}
                  </DashboardWithToken>
                }
              />
            </Route>
            <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
              <Route
                path="/admin"
                element={
                  <DashboardWithToken>
                    {(getIdToken) => (
                      <AdminUserManagementDashboard
                        getIdToken={getIdToken}
                        apiBaseUrl={apiBaseUrl}
                      />
                    )}
                  </DashboardWithToken>
                }
              />
              <Route
                path="/admin/users"
                element={
                  <DashboardWithToken>
                    {(getIdToken) => (
                      <AdminUserManagementDashboard
                        getIdToken={getIdToken}
                        apiBaseUrl={apiBaseUrl}
                      />
                    )}
                  </DashboardWithToken>
                }
              />
            </Route>
            <Route element={<ProtectedRoute allowedRoles={['admin', 'member']} />}>
              <Route
                path="/leaderboards"
                element={
                  <DashboardWithToken>
                    {(getIdToken) => (
                      <FullLeaderboardsPage
                        getIdToken={getIdToken}
                        apiBaseUrl={apiBaseUrl}
                      />
                    )}
                  </DashboardWithToken>
                }
              />
            </Route>
            <Route element={<ProtectedRoute allowedRoles={['pastor']} />}>
              <Route
                path="/pastor"
                element={
                  <DashboardWithToken>
                    {(getIdToken) => (
                      <PastorDashboard
                        getIdToken={getIdToken}
                        apiBaseUrl={apiBaseUrl}
                      />
                    )}
                  </DashboardWithToken>
                }
              />
            </Route>
            <Route element={<ProtectedRoute allowedRoles={['member']} />}>
              <Route
                path="/member"
                element={
                  <DashboardWithToken>
                    {(getIdToken) => (
                      <BeneficiaryDashboard
                        getIdToken={getIdToken}
                        apiBaseUrl={apiBaseUrl}
                      />
                    )}
                  </DashboardWithToken>
                }
              />
              <Route
                path="/beneficiary"
                element={
                  <DashboardWithToken>
                    {(getIdToken) => (
                      <BeneficiaryDashboard
                        getIdToken={getIdToken}
                        apiBaseUrl={apiBaseUrl}
                      />
                    )}
                  </DashboardWithToken>
                }
              />
              <Route
                path="/profile"
                element={
                  <DashboardWithToken>
                    {(getIdToken) => (
                      <BeneficiaryDashboard
                        getIdToken={getIdToken}
                        apiBaseUrl={apiBaseUrl}
                      />
                    )}
                  </DashboardWithToken>
                }
              />
            </Route>
            <Route path="*" element={<HomeRedirect />} />
            </Routes>
            </Suspense>
          </BrowserRouter>
        </ToastProvider>
      </ThemeProvider>
    </AuthProvider>
  );
}

function DashboardWithToken({ children }) {
  const { getIdToken } = useAuth();
  return children(getIdToken);
}
