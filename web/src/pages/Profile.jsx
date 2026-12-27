import { useState } from 'react';
import { Link } from 'react-router-dom';
import { KeyRound, Mail, UserRound } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';

export default function Profile() {
  const { user, updateUser } = useAuth();
  const [form, setForm] = useState({
    fullName: user.fullName || '',
    email: user.email || '',
    phone: user.phone || '',
    currentPassword: '',
  });
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const response = await api.patch('/auth/profile', form);
      updateUser(response.data.user);
      setForm((current) => ({ ...current, currentPassword: '' }));
      toast.success('Profile updated.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <p className="text-sm font-semibold uppercase tracking-wider text-brand-700">Account</p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">Profile</h1>
        <p className="mt-1 text-slate-600">View your account information and manage your settings.</p>
      </header>

      <section className="card">
        <div className="mb-6 flex items-center gap-4">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-100 text-brand-800">
            <UserRound className="h-7 w-7" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">{user.fullName}</h2>
            <p className="text-sm text-slate-500">{user.role === 'GUARDIAN' ? 'Guardian account' : 'Student account'}</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="label" htmlFor="profileFullName">Full name</label>
            <input
              id="profileFullName"
              className="input"
              value={form.fullName}
              onChange={(event) => setForm({ ...form, fullName: event.target.value })}
              required
            />
          </div>
          <div>
            <label className="label" htmlFor="profileEmail">Email address</label>
            <input
              id="profileEmail"
              className="input"
              type="email"
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
            />
            <p className="mt-1 text-xs text-slate-500">
              Use an inbox you can access to receive study-window and cancellation emails.
            </p>
          </div>
          <div>
            <label className="label" htmlFor="profilePhone">Phone number</label>
            <input
              id="profilePhone"
              className="input"
              type="tel"
              value={form.phone}
              onChange={(event) => setForm({ ...form, phone: event.target.value })}
            />
          </div>
          <div>
            <label className="label" htmlFor="profileCurrentPassword">Confirm with current password</label>
            <input
              id="profileCurrentPassword"
              className="input"
              type="password"
              autoComplete="current-password"
              value={form.currentPassword}
              onChange={(event) => setForm({ ...form, currentPassword: event.target.value })}
              required
            />
          </div>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save profile'}
          </button>
        </form>
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Link to="/settings/password" className="card flex items-center gap-3 hover:border-brand-300">
          <KeyRound className="h-5 w-5 text-brand-700" />
          <span className="font-medium text-slate-900">Change password</span>
        </Link>
        <Link to="/settings/notifications" className="card flex items-center gap-3 hover:border-brand-300">
          <Mail className="h-5 w-5 text-brand-700" />
          <span className="font-medium text-slate-900">Notification preferences</span>
        </Link>
      </section>
    </div>
  );
}
