import { useState } from 'react';
import { Link, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { ScreenShareProvider, useScreenShare } from '../context/ScreenShareContext';
import {
  Bell,
  BookOpen,
  ChevronDown,
  Clock,
  Home,
  KeyRound,
  LogOut,
  Moon,
  MonitorUp,
  Sun,
  User,
  UserRound,
} from 'lucide-react';

export default function Layout() {
  const { user, logout } = useAuth();
  return (
    <ScreenShareProvider>
      <LayoutContent user={user} logout={logout} />
    </ScreenShareProvider>
  );
}

function LayoutContent({ user, logout }) {
  const { theme, toggleTheme } = useTheme();
  const {
    shareStatus,
    shareRequest,
    acceptScreenShare,
    stopSharing,
  } = useScreenShare();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  const navItems = user.role === 'STUDENT'
    ? [
        { label: 'Dashboard', href: '/dashboard', icon: Home },
        { label: 'Schedule', href: '/schedule', icon: Clock },
        { label: 'Verification', href: '/verification', icon: BookOpen },
      ]
    : [
        { label: 'Students', href: '/guardian', icon: User },
        { label: 'Alerts', href: '/guardian/alerts', icon: Bell },
      ];

  const signOut = async () => {
    setMenuOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <nav className="sticky top-0 z-50 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/dashboard" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 font-bold text-white">
              D
            </span>
            <span className="text-lg font-bold tracking-tight text-brand-900">Disanalyzer</span>
          </Link>

          <div className="hidden items-center gap-6 md:flex">
            {navItems.map((item) => (
              <Link
                key={item.label}
                to={item.href}
                className="inline-flex items-center text-sm font-medium text-slate-600 transition-colors hover:text-brand-600"
              >
                <item.icon className="mr-1.5 h-4 w-4" /> {item.label}
              </Link>
            ))}
          </div>

          <div className="flex items-center gap-2 sm:gap-4">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 transition-colors hover:bg-slate-50 hover:text-brand-700"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <div className="relative">
              <button
                type="button"
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                aria-label="Open profile menu"
                onClick={() => setMenuOpen((open) => !open)}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-slate-50"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-800">
                  {user?.fullName?.charAt(0)?.toUpperCase() || <UserRound className="h-4 w-4" />}
                </span>
                <span className="hidden text-left sm:block">
                  <span className="block text-sm font-medium text-slate-800">{user?.fullName}</span>
                  <span className="block text-xs text-slate-500">
                    {user?.role === 'STUDENT' ? 'Student' : 'Guardian'}
                  </span>
                </span>
                <ChevronDown className="hidden h-4 w-4 text-slate-500 sm:block" />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 z-50 mt-2 w-60 rounded-xl border border-slate-200 bg-white p-2 shadow-lg"
                >
                  <Link
                    role="menuitem"
                    to="/profile"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    <User className="h-4 w-4" /> Profile
                  </Link>
                  <Link
                    role="menuitem"
                    to="/settings/password"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    <KeyRound className="h-4 w-4" /> Change password
                  </Link>
                  <Link
                    role="menuitem"
                    to="/settings/notifications"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    <Bell className="h-4 w-4" /> Notification preferences
                  </Link>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={signOut}
                    className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-red-600 hover:bg-red-50"
                  >
                    <LogOut className="h-4 w-4" /> Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </nav>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {user.role === 'STUDENT' && shareStatus !== 'idle' && (
          <div className="mb-6 flex flex-col gap-3 rounded-xl border border-brand-200 bg-brand-50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm font-medium text-brand-900">
              {shareStatus === 'connected'
                ? 'Your guardian is viewing your shared screen.'
                : shareStatus === 'waiting'
                  ? 'Your screen is captured. Waiting for your guardian to accept.'
                  : shareStatus === 'starting'
                    ? 'Waiting for browser screen-capture permission.'
                    : 'Connecting the screen share…'}
            </p>
            <button type="button" className="btn-outline" onClick={() => stopSharing()}>
              Stop sharing
            </button>
          </div>
        )}
        {user.role === 'GUARDIAN' && shareRequest && (
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="screen-share-request-title"
            className="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-5"
          >
            <p className="text-sm font-semibold uppercase tracking-wider text-amber-800">
              Screen-sharing request
            </p>
            <h2 id="screen-share-request-title" className="mt-1 text-lg font-bold text-slate-900">
              {shareRequest.studentName} is ready to share a screen
            </h2>
            <p className="mt-2 text-sm text-slate-700">
              The student approved screen capture. Accept only if you want to view the selected
              screen. Video is relayed through the configured self-hosted TURN server.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <button type="button" className="btn-primary" onClick={acceptScreenShare}>
                <MonitorUp className="mr-2 h-4 w-4" /> Accept and view
              </button>
              <button type="button" className="btn-outline" onClick={() => stopSharing()}>
                Decline
              </button>
            </div>
          </section>
        )}
        <Outlet />
      </main>
    </div>
  );
}
