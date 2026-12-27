import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Bell, Mail } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';

export default function NotificationPreferences() {
  const { user } = useAuth();
  const [enabled, setEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get('/auth/me')
      .then((response) => {
        setEnabled(response.data.user.emailNotificationsEnabled);
      })
      .catch((error) => {
        toast.error(error.response?.data?.message || 'Unable to load notification preferences.');
      })
      .finally(() => setLoading(false));
  }, []);

  const updatePreference = async (value) => {
    setSaving(true);
    try {
      const response = await api.patch('/auth/notification-preferences', {
        emailNotificationsEnabled: value,
      });
      setEnabled(response.data.preferences.emailNotificationsEnabled);
      toast.success(value ? 'Email notifications enabled.' : 'Email notifications paused.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to update notification preferences.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link to="/profile" className="inline-flex items-center gap-2 text-sm font-medium text-brand-700 hover:text-brand-800">
        <ArrowLeft className="h-4 w-4" /> Back to profile
      </Link>

      <section className="card">
        <div className="mb-6 flex items-center gap-3">
          <Bell className="h-5 w-5 text-brand-700" />
          <div>
            <h1 className="text-xl font-bold text-slate-900">Notification preferences</h1>
            <p className="mt-1 text-sm text-slate-500">Choose whether this account receives email updates.</p>
          </div>
        </div>

        <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 p-4">
          <div className="flex gap-3">
            <Mail className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" />
            <div>
              <h2 className="font-semibold text-slate-900">Study window emails</h2>
              <p className="mt-1 text-sm text-slate-500">
                {user.role === 'GUARDIAN'
                  ? 'Receive email when a linked student schedules a window or asks to cancel one.'
                  : 'Your linked guardian receives schedule and cancellation emails. This setting controls emails sent to your own account.'}
              </p>
              {!user.email && (
                <p className="mt-2 text-sm text-amber-700">Add an email address to enable email notifications.</p>
              )}
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label="Email notifications"
            disabled={loading || saving || !user.email}
            onClick={() => updatePreference(!enabled)}
            className={`relative mt-1 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
              enabled ? 'bg-brand-600' : 'bg-slate-300'
            }`}
          >
            <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
              enabled ? 'translate-x-5' : 'translate-x-0.5'
            }`} />
          </button>
        </div>
      </section>
    </div>
  );
}
