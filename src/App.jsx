import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { Brand } from './components/UI';
import WaterCursor from './components/WaterCursor';
import PublicLayout from './components/PublicSite';
import CitizenLayout from './layouts/CitizenLayout';
import OperatorLayout from './layouts/OperatorLayout';
import Home from './pages/public/Home';
import Track from './pages/public/Track';
import LiveMapPage from './pages/public/LiveMapPage';
import AnalyticsPage from './pages/public/AnalyticsPage';
import ResourcesPage from './pages/public/ResourcesPage';
import AboutPage from './pages/public/AboutPage';
import { LoginPage, RegisterPage } from './pages/public/AuthUnified';
import AlertsPage from './pages/public/AlertsPage';
import SheltersPage from './pages/public/SheltersPage';
import PreparePage from './pages/public/PreparePage';
import SafePage from './pages/public/SafePage';
import { OperatorLogin } from './pages/AuthPages';
import PortalHome from './pages/citizen/PortalHome';
import MyRequests from './pages/citizen/MyRequests';
import NewRequest from './pages/citizen/NewRequest';
import Notifications from './pages/citizen/Notifications';
import CitizenRequestDetail from './pages/citizen/RequestDetail';
import Dashboard from './pages/operator/Dashboard';
import MapPage from './pages/operator/MapPage';
import Requests from './pages/operator/Requests';
import Clusters from './pages/operator/Clusters';
import Optimize from './pages/operator/Optimize';
import Missions from './pages/operator/Missions';
import Resources from './pages/operator/Resources';
import OperatorAnalytics from './pages/operator/Analytics';

function BootScreen() {
  return (
    <div className="boot-screen">
      <Brand light />
      <div className="boot-loader">
        <span />
      </div>
      <p>Connecting to flood response coordination…</p>
    </div>
  );
}

function RequireKind({ kind, children }) {
  const { user, loading } = useAuth();
  if (loading) return <BootScreen />;
  if (!user) {
    return <Navigate to={kind === 'operator' ? '/ops/login' : '/portal/login'} replace />;
  }
  if (user.kind !== kind) {
    return <Navigate to={user.kind === 'operator' ? '/ops' : '/portal'} replace />;
  }
  return children;
}

export default function App() {
  return (
    <>
      <WaterCursor />
      <Routes>
      <Route element={<PublicLayout />}>
        <Route path="/" element={<Home />} />
        <Route path="/track" element={<Track />} />
        <Route path="/alerts" element={<AlertsPage />} />
        <Route path="/shelters" element={<SheltersPage />} />
        <Route path="/prepare" element={<PreparePage />} />
        <Route path="/safe" element={<SafePage />} />
        <Route path="/resources" element={<ResourcesPage />} />
        <Route path="/live-map" element={<LiveMapPage />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="/about" element={<AboutPage />} />
        {/* The operator gate wears the public site's first page: same nav, hero
            photo and sky treatment, with the sign-in card inside it. */}
        <Route path="/ops/login" element={<OperatorLogin />} />
      </Route>

      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />

      {/* Legacy citizen auth URLs now use the unified email + password page
          (which includes demo verification), so there is one registration flow. */}
      <Route path="/portal/login" element={<LoginPage />} />
      <Route path="/portal/register" element={<RegisterPage />} />
      <Route
        path="/portal"
        element={
          <RequireKind kind="citizen">
            <CitizenLayout />
          </RequireKind>
        }
      >
        <Route index element={<PortalHome />} />
        <Route path="my-requests" element={<MyRequests />} />
        <Route path="new" element={<NewRequest />} />
        <Route path="requests/:code" element={<CitizenRequestDetail />} />
        <Route path="notifications" element={<Notifications />} />
      </Route>

      <Route
        path="/ops"
        element={
          <RequireKind kind="operator">
            <OperatorLayout />
          </RequireKind>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="analytics" element={<OperatorAnalytics />} />
        <Route path="map" element={<MapPage />} />
        <Route path="requests" element={<Requests />} />
        <Route path="clusters" element={<Clusters />} />
        <Route path="optimize" element={<Optimize />} />
        <Route path="missions" element={<Missions />} />
        <Route path="resources" element={<Resources />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
