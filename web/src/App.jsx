import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import Login from './pages/Login';
import StudentDashboard from './pages/StudentDashboard';
import GuardianDashboard from './pages/GuardianDashboard';
import Schedule from './pages/Schedule';
import GuardianAlerts from './pages/GuardianAlerts';
import Verification from './pages/Verification';
import Layout from './components/Layout';
import Profile from './pages/Profile';
import ChangePassword from './pages/ChangePassword';
import NotificationPreferences from './pages/NotificationPreferences';

function ProtectedRoute({ children, role }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (role && user.role !== role) {
    return <Navigate to={user.role === 'GUARDIAN' ? '/guardian' : '/dashboard'} replace />;
  }
  return children;
}

function RoleHome() {
  const { user } = useAuth();
  return <Navigate to={user.role === 'GUARDIAN' ? '/guardian' : '/dashboard'} replace />;
}

function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
              <Route path="/" element={<RoleHome />} />
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute role="STUDENT">
                    <StudentDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/schedule"
                element={
                  <ProtectedRoute role="STUDENT">
                    <Schedule />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/verification"
                element={
                  <ProtectedRoute role="STUDENT">
                    <Verification />
                  </ProtectedRoute>
                }
              />
            <Route path="/profile" element={<Profile />} />
            <Route path="/settings/password" element={<ChangePassword />} />
            <Route path="/settings/notifications" element={<NotificationPreferences />} />
            <Route
              path="/guardian/*"
              element={
                <ProtectedRoute role="GUARDIAN">
                  <GuardianDashboard />
                </ProtectedRoute>
              }
            >
              <Route index element={<GuardianDashboard />} />
              <Route path="alerts" element={<GuardianAlerts />} />
              <Route path="students/:studentId/blocks" element={<GuardianDashboard />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
