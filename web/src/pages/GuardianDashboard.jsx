import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useScreenShare } from '../context/ScreenShareContext';
import api from '../services/api';
import { toast } from 'react-hot-toast';
import { User, ShieldAlert, Clock, CheckCircle2, Bell, Lock } from 'lucide-react';

export default function GuardianDashboard() {
  const { user } = useAuth();
  const { remoteStream, viewingBlockId, shareStatus, stopSharing } = useScreenShare();
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('students');
  const [inviteCode, setInviteCode] = useState('');
  const [linking, setLinking] = useState(false);
  const screenVideoRef = useRef(null);

  useEffect(() => {
    loadStudents();
  }, []);

  useEffect(() => {
    if (screenVideoRef.current && remoteStream) {
      screenVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  const loadStudents = async () => {
    try {
      const res = await api.get('/guardian/students');
      setStudents(res.data.students || []);
    } catch (err) {
      toast.error('Failed to load linked students');
    } finally {
      setLoading(false);
    }
  };

  const acceptInvite = async (e) => {
    e.preventDefault();
    setLinking(true);
    try {
      const res = await api.post('/guardian/invites/accept', { inviteCode });
      setInviteCode('');
      toast.success(`${res.data.student.fullName} is now linked to your account.`);
      await loadStudents();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not accept invite code.');
    } finally {
      setLinking(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-brand-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Guardian Dashboard</h1>
          <p className="text-slate-600">
            Monitor your linked students' study sessions and respond to alerts.
          </p>
        </div>
        <div className="flex items-center gap-3 px-4 py-2 rounded-lg bg-brand-50 border border-brand-200 text-brand-800 text-sm font-medium">
          <ShieldAlert className="w-4 h-4 mr-2" />
          You have authority over {students.length} student(s)
        </div>
      </div>

      <form onSubmit={acceptInvite} className="card space-y-3">
        <div>
          <h2 className="font-bold text-slate-900">Link a student</h2>
          <p className="mt-1 text-sm text-slate-600">
            Enter the invite code shared by the student to link their account.
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            className="input font-mono uppercase"
            aria-label="Student invite code"
            placeholder="Paste 24-character invite code"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value)}
            autoComplete="off"
            required
          />
          <button type="submit" className="btn-primary shrink-0" disabled={linking}>
            {linking ? 'Linking...' : 'Accept invite'}
          </button>
        </div>
      </form>

      {viewingBlockId && (
        <section className="card">
          <div className="mb-4 flex items-center justify-between gap-4">
            <div>
              <h2 className="font-bold text-slate-900">Live student screen</h2>
              <p className="text-sm text-slate-600">
                {shareStatus === 'connected'
                  ? 'You are viewing the screen the student chose to share.'
                  : 'Connecting to the student’s screen…'}
              </p>
            </div>
            <button type="button" className="btn-outline" onClick={() => stopSharing()}>
              Stop viewing
            </button>
          </div>
          {remoteStream ? (
            <video
              ref={screenVideoRef}
              autoPlay
              playsInline
              controls
              className="max-h-[70vh] w-full rounded-lg bg-slate-950"
              aria-label="Live screen shared by the student"
            />
          ) : (
            <div className="flex min-h-48 items-center justify-center rounded-lg bg-slate-950 text-sm text-white">
              Waiting for the student’s shared screen…
            </div>
          )}
        </section>
      )}

      <div className="flex gap-2 mb-6">
        <button
          onClick={() => setActiveTab('students')}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
            activeTab === 'students' ? 'bg-brand-600 text-white' : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <User className="w-4 h-4 mr-2" /> Linked Students
        </button>
        <button
          onClick={() => setActiveTab('alerts')}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
            activeTab === 'alerts' ? 'bg-brand-600 text-white' : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Bell className="w-4 h-4 mr-2" /> Alerts ({students.reduce((acc, s) => acc + (s.activeBlock ? 1 : 0), 0)})
        </button>
      </div>

      {activeTab === 'students' ? (
        <div className="card">
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="pb-3 text-sm font-semibold text-slate-500">Student</th>
                  <th className="pb-3 text-sm font-semibold text-slate-500">Contact</th>
                  <th className="pb-3 text-sm font-semibold text-slate-500">Current Block</th>
                  <th className="pb-3 text-sm font-semibold text-slate-500">Status</th>
                  <th className="pb-3 text-sm font-semibold text-slate-500 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {students.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="py-8 text-center text-slate-500">
                      No linked students yet. Ask your student to send you an invite code.
                    </td>
                  </tr>
                ) : (
                  students.map((s) => {
                    const block = s.activeBlock;
                    return (
                      <tr key={s.student.id} className="border-b border-slate-100 hover:bg-slate-50 transition-colors">
                        <td className="py-3 text-sm font-medium text-slate-900">{s.student.fullName}</td>
                        <td className="py-3 text-sm text-slate-600">
                          {s.student.email || s.student.phone || '—'}
                        </td>
                        <td className="py-3 text-sm">
                          {block ? (
                            <span className="flex items-center gap-2">
                              {block.mode === 'SOFT_COPY' ? '📱' : '📖'}
                              {block.startTime ? new Date(block.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                              {' – '}
                              {block.endTime ? new Date(block.endTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                            </span>
                          ) : (
                            <span className="text-slate-400">No active block</span>
                          )}
                        </td>
                        <td className="py-3 text-sm">
                          {block ? (
                            <span className={`px-2 py-1 rounded text-xs font-bold ${
                              block.status === 'LOCKED' ? 'bg-red-100 text-red-700' :
                              block.status === 'WARNING' ? 'bg-amber-100 text-amber-700' :
                              'bg-brand-100 text-brand-700'
                            }`}>{block.status}</span>
                          ) : (
                            <span className="text-slate-400 text-xs">Idle</span>
                          )}
                        </td>
                        <td className="py-3 text-sm text-right">
                          {block && block.status === 'LOCKED' && (
                            <button
                              onClick={() => {
                                if (confirm('Confirm temporary block release for this student?')) {
                                  // find the alert for this block - simplified
                                  toast.info('Use the Alerts tab to respond to active alerts');
                                }
                              }}
                              className="text-brand-600 hover:underline text-sm"
                            >
                              <Lock className="w-3 h-3 mr-1" /> Manage Block
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="card">
          <h3 className="font-bold text-lg text-slate-900 mb-4 flex items-center gap-2">
            <Bell className="w-5 h-5 text-red-600" /> Flash Alerts
          </h3>
          <p className="text-sm text-slate-600 mb-6">
            Urgent alerts appear here when a student crosses their distraction limit. Respond immediately with Dismiss or Confirm Temporary Block.
          </p>
          <div className="text-center py-10 text-slate-500">
            <ShieldAlert className="w-16 h-16 mx-auto mb-4 opacity-20" />
            <p>No active alerts. You'll be notified here when a student needs your attention.</p>
          </div>
        </div>
      )}
    </div>
  );
}
