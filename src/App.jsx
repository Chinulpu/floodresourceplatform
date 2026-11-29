import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { Brand } from './components/UI';
import CitizenLayout from './layouts/CitizenLayout';
import OperatorLayout from './layouts/OperatorLayout';
import Landing from './pages/Landing';
import { CitizenLogin, CitizenRegister, OperatorLogin } from './pages/AuthPages';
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
    <Routes>
      <Route path="/" element={<Landing />} />

      <Route path="/portal/login" element={<CitizenLogin />} />
      <Route path="/portal/register" element={<CitizenRegister />} />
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

      <Route path="/ops/login" element={<OperatorLogin />} />
      <Route
        path="/ops"
        element={
          <RequireKind kind="operator">
            <OperatorLayout />
          </RequireKind>
        }
      >
        <Route index element={<Dashboard />} />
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
