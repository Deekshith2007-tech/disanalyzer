import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { toast } from 'react-hot-toast';
import {
  Clock,
  ShieldAlert,
  Lock,
  Play,
  StopCircle,
  CheckCircle2,
  AlertCircle,
  BookOpen,
  Smartphone,
  ShieldCheck,
  Users,
  Copy,
} from 'lucide-react';

export default function StudentDashboard() {
  const { user } = useAuth();
  const [blocks, setBlocks] = useState([]);
  const [activeBlock, setActiveBlock] = useState(null);
  const [loading, setLoading] = useState(true);
  const [guardianLinked, setGuardianLinked] = useState(false);
  const [inviteCode, setInviteCode] = useState('');
  const [inviteLoading, setInviteLoading] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [bRes, gRes] = await Promise.all([
        api.get('/study-blocks'),
        api.get('/auth/linked-guardians'),
      ]);
      setBlocks(bRes.data.blocks || []);
      const now = new Date();
      const active = (bRes.data.blocks || []).find(
        (b) =>
          ['ACTIVE', 'WARNING', 'LOCKED'].includes(b.status) &&
          new Date(b.startTime) <= now &&
          new Date(b.endTime) > now
      );
      setActiveBlock(active || null);
      setGuardianLinked((gRes.data.guardians || []).length > 0);
    } catch (err) {
      setBlocks([]);
      toast.error(err.response?.data?.message || 'Unable to load your study data.');
    } finally {
      setLoading(false);
    }
  };

  const cancelBlock = async (id) => {
    try {
      const response = await api.post(`/study-blocks/${id}/cancel`);
      if (response.data.emailSent) {
        toast.success('Cancellation request emailed to the guardian for approval.');
      } else {
        toast.error('Request recorded, but the guardian email could not be sent. They can still review it in Alerts.');
      }
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to cancel');
    }
  };

  const generateGuardianInvite = async () => {
    setInviteLoading(true);
    try {
      const res = await api.post('/auth/guardian-invite');
      setInviteCode(res.data.inviteCode);
      toast.success('Invite code ready to share with your parent or guardian.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not create an invite code.');
    } finally {
      setInviteLoading(false);
    }
  };

  const copyInviteCode = async () => {
    try {
      await navigator.clipboard.writeText(inviteCode);
      toast.success('Invite code copied.');
    } catch {
      toast.error('Could not copy the code. Please select and copy it.');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="flex flex-col items-center gap-3 animate-pulse">
          <ShieldAlert className="w-10 h-10 text-brand-600" />
          <p className="text-slate-500">Loading your study data...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Study Dashboard</h1>
          <p className="text-slate-600">
            Welcome back, {user.fullName}. Manage your focus sessions here.
          </p>
        </div>
        {!guardianLinked && (
          <div className="flex items-center gap-3 px-4 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-sm font-medium">
            <AlertCircle className="w-4 h-4 mr-2" />
            Link a guardian before starting a study session
          </div>
        )}
      </div>

      {!guardianLinked && (
        <section className="card border border-amber-200 bg-amber-50">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-bold text-slate-900">Link a parent or guardian</h2>
              <p className="mt-1 text-sm text-slate-700">
                Generate a one-time code and share it with them. They can accept it from their Guardian Dashboard.
                The code expires after 24 hours.
              </p>
            </div>
            <button
              type="button"
              onClick={generateGuardianInvite}
              disabled={inviteLoading}
              className="btn-primary shrink-0"
            >
              {inviteLoading ? 'Generating...' : inviteCode ? 'Show invite code' : 'Generate invite code'}
            </button>
          </div>
          {inviteCode && (
            <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-white p-3">
              <code className="break-all font-mono text-lg font-bold tracking-wider text-slate-900">
                {inviteCode}
              </code>
              <button type="button" onClick={copyInviteCode} className="btn-outline">
                <Copy className="mr-2 h-4 w-4" /> Copy code
              </button>
            </div>
          )}
        </section>
      )}

      {/* Status cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="card">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-slate-500">Study Blocks</p>
              <p className="text-2xl font-bold text-slate-900">{blocks.length}</p>
            </div>
            <div className="w-10 h-10 rounded-lg bg-brand-100 flex items-center justify-center text-brand-600">
              <BookOpen className="w-5 h-5" />
            </div>
          </div>
        </div>

        <div className="card">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-slate-500">Guardian Linked</p>
              <p className="text-2xl font-bold">
                {guardianLinked ? (
                  <span className="text-success-600 flex items-center gap-2">
                    <CheckCircle2 className="w-5 h-5" /> Yes
                  </span>
                ) : (
                  <span className="text-red-600 flex items-center gap-2">
                    <Lock className="w-5 h-5" /> No
                  </span>
                )}
              </p>
            </div>
            <div className="w-10 h-10 rounded-lg flex items-center justify-center">
              {guardianLinked ? (
                <div className="bg-success-100 text-success-600"><CheckCircle2 className="w-5 h-5" /></div>
              ) : (
                <div className="bg-red-100 text-red-600"><Lock className="w-5 h-5" /></div>
              )}
            </div>
          </div>
        </div>

        <div className="card">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-slate-500">Current Status</p>
              <p className="text-2xl font-bold">
                {activeBlock?.status
                  ? activeBlock.status.charAt(0).toUpperCase() + activeBlock.status.slice(1).toLowerCase()
                  : 'Idle'
                }
              </p>
            </div>
            <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
              activeBlock?.status === 'LOCKED'
                ? 'bg-red-600'
                : activeBlock?.status === 'WARNING'
                ? 'bg-amber-500'
                : activeBlock?.status === 'ACTIVE'
                ? 'bg-brand-600'
                : 'bg-slate-200'
            }`}>
              {activeBlock?.status === 'LOCKED' ? (
                <Lock className="w-5 h-5 text-white" />
              ) : activeBlock?.status === 'WARNING' ? (
                <AlertCircle className="w-5 h-5 text-white" />
              ) : activeBlock?.status === 'ACTIVE' ? (
                <Play className="w-5 h-5 text-white" />
              ) : (
                <Clock className="w-5 h-5 text-slate-400" />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Active block card */}
      {activeBlock && (
        <div className={`card border-2 ${
          activeBlock.status === 'LOCKED'
            ? 'border-red-500 bg-red-50'
            : activeBlock.status === 'WARNING'
            ? 'border-amber-500 bg-amber-50'
            : 'border-brand-500 bg-brand-50'
        }`}>
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-bold text-lg text-slate-900">
                {activeBlock.mode === 'SOFT_COPY' ? '📱 Soft Copy Study' : '📖 Hard Copy Study'}
              </h3>
              <p className="text-slate-600 text-sm">
                {new Date(activeBlock.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} –{' '}
                {new Date(activeBlock.endTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </p>
            </div>
            <span className={`px-3 py-1 rounded-full text-xs font-bold ${
              activeBlock.status === 'LOCKED'
                ? 'bg-red-100 text-red-700'
                : activeBlock.status === 'WARNING'
                ? 'bg-amber-100 text-amber-700'
                : 'bg-brand-100 text-brand-700'
            }`}>
              {activeBlock.status}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
            <div className="bg-white p-4 rounded-lg border border-slate-200">
              <p className="text-xs text-slate-500 uppercase font-semibold">Grace Limit</p>
              <p className="text-xl font-bold text-slate-900">{activeBlock.graceLimitMinutes} min</p>
            </div>
            <div className="bg-white p-4 rounded-lg border border-slate-200">
              <p className="text-xs text-slate-500 uppercase font-semibold">Distraction Time</p>
              <p className="text-xl font-bold text-slate-900">{activeBlock.distractionMinutes} min</p>
            </div>
            <div className="bg-white p-4 rounded-lg border border-slate-200">
              <p className="text-xs text-slate-500 uppercase font-semibold">Blocked</p>
              <p className="text-xl font-bold">{activeBlock.isBlocked ? 'Yes' : 'No'}</p>
            </div>
            <div className="bg-white p-4 rounded-lg border border-slate-200">
              <p className="text-xs text-slate-500 uppercase font-semibold">Guardian</p>
              <p className="text-sm font-bold text-slate-700">{activeBlock.guardian?.fullName || '—'}</p>
            </div>
          </div>

          {activeBlock.status === 'LOCKED' && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-6">
              <h4 className="font-bold text-red-900 mb-2">
                <Lock className="w-4 h-4 mr-2" /> Temporary Block Active
              </h4>
              <p className="text-red-700 text-sm">
                Your guardian has been alerted. Restrictions will lift automatically when this block ends at{' '}
                {new Date(activeBlock.endTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.
              </p>
            </div>
          )}
        </div>
      )}

      <div className="card flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="font-bold text-lg text-slate-900">Plan your next focus window</h3>
          <p className="mt-1 text-sm text-slate-600">
            Choose Soft Copy or Hard Copy, add study material, and notify your guardian.
          </p>
        </div>
        <Link to="/schedule" className="btn-primary shrink-0">
          <Clock className="mr-2 h-4 w-4" /> Open study schedule
        </Link>
      </div>

      {/* Recent blocks */}
      {blocks.length > 0 && (
        <div className="card">
          <h3 className="font-bold text-lg text-slate-900 mb-4">Recent Blocks</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="pb-3 text-sm font-semibold text-slate-500">Mode</th>
                  <th className="pb-3 text-sm font-semibold text-slate-500">Window</th>
                  <th className="pb-3 text-sm font-semibold text-slate-500">Status</th>
                  <th className="pb-3 text-sm font-semibold text-slate-500">Distraction</th>
                  <th className="pb-3 text-sm font-semibold text-slate-500 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {blocks.slice(0, 8).map((b) => {
                  const cancellationPending = b.alerts?.some(
                    (alert) => alert.kind === 'CANCELLATION_REQUEST'
                  );
                  return (
                  <tr key={b.id} className="border-b border-slate-100 hover:bg-slate-50 transition-colors">
                    <td className="py-3 text-sm">
                      {b.mode === 'SOFT_COPY' ? '📱 Soft Copy' : '📖 Hard Copy'}
                    </td>
                    <td className="py-3 text-sm text-slate-600">
                      {new Date(b.startTime).toLocaleDateString()} {new Date(b.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} –{' '}
                      {new Date(b.endTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td className="py-3 text-sm">
                      <span className={`px-2 py-1 rounded text-xs font-bold ${
                        b.status === 'LOCKED' ? 'bg-red-100 text-red-700' :
                        b.status === 'WARNING' ? 'bg-amber-100 text-amber-700' :
                        b.status === 'ACTIVE' ? 'bg-brand-100 text-brand-700' :
                        b.status === 'COMPLETED' ? 'bg-slate-100 text-slate-700' :
                        'bg-slate-100 text-slate-700'
                      }`}>{b.status}</span>
                    </td>
                    <td className="py-3 text-sm">{b.distractionMinutes} min</td>
                    <td className="py-3 text-sm text-right">
                      {cancellationPending && (
                        <span className="text-xs font-medium text-amber-700">Awaiting guardian approval</span>
                      )}
                      {b.status === 'SCHEDULED' && b.studentId === user.id && !cancellationPending && (
                        <button
                          onClick={() => cancelBlock(b.id)}
                          className="text-red-600 text-sm hover:underline"
                        >
                          Cancel
                        </button>
                      )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
