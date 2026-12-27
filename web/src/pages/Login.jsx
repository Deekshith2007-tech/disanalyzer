import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { Mail, Phone, User as UserIcon, Lock, ArrowRight } from 'lucide-react';

export default function Login() {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [role, setRole] = useState('STUDENT');
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await api.post('/auth/login', {
          email: form.email || undefined,
          phone: form.phone || undefined,
          password: form.password,
        });
        login(res.data.tokens.accessToken, res.data.tokens.refreshToken, res.data.user);
        const returnTo = location.state?.from;
        const destination = returnTo
          ? `${returnTo.pathname}${returnTo.search || ''}${returnTo.hash || ''}`
          : res.data.user.role === 'GUARDIAN' ? '/guardian' : '/dashboard';
        navigate(destination, { replace: true });
      } else {
        await api.post('/auth/register', {
          fullName: form.fullName,
          email: form.email || undefined,
          phone: form.phone || undefined,
          password: form.password,
          role,
        });
        setMode('login');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-100 px-4">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-xl border border-slate-200 p-8">
        <div className="text-center mb-8">
          <div className="w-12 h-12 rounded-lg bg-brand-600 flex items-center justify-center text-white font-bold mx-auto mb-4">
            D
          </div>
          <h2 className="text-2xl font-bold text-slate-900">
            {mode === 'login' ? 'Welcome back' : 'Create account'}
          </h2>
          <p className="text-slate-600 text-sm mt-2">
            Disanalyzer — Distraction Analyzer &amp; Study Focus
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <>
              <div>
                <label className="label">Full Name</label>
                <input
                  className="input"
                  name="fullName"
                  placeholder="John Doe"
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  required
                />
              </div>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setRole('STUDENT')}
                  className={`flex-1 py-2 rounded-lg border text-sm font-medium transition-all ${
                    role === 'STUDENT'
                      ? 'bg-brand-50 border-brand-200 text-brand-700'
                      : 'border-slate-300 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Student
                </button>
                <button
                  type="button"
                  onClick={() => setRole('GUARDIAN')}
                  className={`flex-1 py-2 rounded-lg border text-sm font-medium transition-all ${
                    role === 'GUARDIAN'
                      ? 'bg-brand-50 border-brand-200 text-brand-700'
                      : 'border-slate-300 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Guardian
                </button>
              </div>
            </>
          )}

          <div>
            <label className="label">Email or Phone</label>
            <div className="relative">
              {mode === 'login' ? (
                <>
                  <Mail className="absolute left-3 top-3 w-4 h-4 text-slate-400" />
                  <input
                    className="input pl-10"
                    name="email"
                    placeholder="email@example.com"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </>
              ) : (
                <>
                  <Phone className="absolute left-3 top-3 w-4 h-4 text-slate-400" />
                  <input
                    className="input pl-10"
                    name="phone"
                    placeholder="+1 234 567 8900"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  />
                </>
              )}
            </div>
          </div>

          {mode === 'login' ? (
            <div>
              <label className="label">Password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-3 w-4 h-4 text-slate-400" />
                <input
                  className="input pl-10"
                  type="password"
                  name="password"
                  placeholder="••••••••"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  required
                />
              </div>
            </div>
          ) : (
            <div>
              <label className="label">Password</label>
              <input
                className="input"
                type="password"
                name="password"
                placeholder="••••••••"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                required
                minLength={6}
              />
            </div>
          )}

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">
              {error}
            </div>
          )}

          <button
            type="submit"
            className="btn-primary w-full py-3"
            disabled={loading}
          >
            <ArrowRight className="w-4 h-4 mr-2" /> {mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <p className="text-center text-sm text-slate-600 mt-6">
          {mode === 'login'
            ? "Don't have an account? "
            : 'Already have an account? '}
          <button
            onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
            className="text-brand-600 font-medium hover:underline"
          >
            {mode === 'login' ? 'Sign up' : 'Sign in'}
          </button>
        </p>
      </div>
    </div>
  );
}
