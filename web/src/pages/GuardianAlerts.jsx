import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { toast } from 'react-hot-toast';
import {
  Bell,
  ShieldAlert,
  X,
  CheckCircle2,
  Lock,
  Clock,
  AlertCircle,
  CalendarClock,
} from 'lucide-react';

export default function GuardianAlerts() {
  const { user } = useAuth();
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    loadAlerts();
  }, []);

  useEffect(() => {
    const requestId = searchParams.get('requestId');
    if (!requestId) return;

    const request = alerts.find(
      (alert) => alert.id === requestId && alert.kind === 'CANCELLATION_REQUEST'
    );
    if (request && request.status !== 'ACTIONED') setSelectedRequest(request);
  }, [alerts, searchParams]);

  const loadAlerts = async () => {
    try {
      const res = await api.get('/guardian/alerts');
      setAlerts(res.data.alerts || []);
    } catch (err) {
      toast.error('Failed to load alerts');
    } finally {
      setLoading(false);
    }
  };

  const respond = async (alertId, action) => {
    try {
      await api.post(`/guardian/alerts/${alertId}/respond`, { guardianAction: action });
      toast.success(
        action === 'APPROVE_CANCEL'
          ? 'Cancellation approved.'
          : action === 'REJECT_CANCEL'
            ? 'The study window will remain scheduled.'
            : `Alert ${action.toLowerCase()}.`
      );
      setSelectedRequest(null);
      if (searchParams.get('requestId') === alertId) {
        const nextParams = new URLSearchParams(searchParams);
        nextParams.delete('requestId');
        setSearchParams(nextParams, { replace: true });
      }
      await loadAlerts();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to respond');
    }
  };

  const statusLabel = (s) => {
    const map = {
      SENT: 'Sent',
      DELIVERED: 'Delivered',
      READ: 'Read',
      ACTIONED: 'Actioned',
      FAILED: 'Email delivery failed',
    };
    return map[s] || s;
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
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Guardian Alerts</h1>
          <p className="text-slate-600">
            Respond to urgent study alerts from your linked students.
          </p>
        </div>
        <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-slate-100 text-slate-600 text-xs font-medium">
          <Bell className="w-3 h-3 mr-1" />
          {alerts.length} alert(s)
        </div>
      </div>

      {alerts.length === 0 ? (
        <div className="card">
          <div className="text-center py-16">
            <ShieldAlert className="w-20 h-20 mx-auto mb-6 text-slate-200" />
            <h3 className="text-lg font-bold text-slate-900 mb-2">No alerts</h3>
            <p className="text-slate-600">
              When a student crosses their distraction limit, a flash-style alert will appear here with Dismiss / Confirm Temporary Block options.
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {alerts.map((alert) => {
            const isActioned = alert.status === 'ACTIONED';
            const isCancellationRequest = alert.kind === 'CANCELLATION_REQUEST';
            return (
              <div
                key={alert.id}
                className={`card border-l-4 p-4 ${
                  !isActioned && !isCancellationRequest
                    ? 'border-red-500 bg-red-50 animate-pulse'
                    : !isActioned
                      ? 'border-amber-500 bg-amber-50'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-brand-100 flex items-center justify-center text-brand-600">
                      <AlertCircle className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="font-bold text-slate-900">
                        {isCancellationRequest ? 'Cancellation request' : 'Study alert'}
                      </h4>
                      <p className="text-sm text-slate-600">
                        {isCancellationRequest
                          ? `${alert.student?.fullName} asked to cancel a scheduled study window.`
                          : `${alert.student?.fullName} crossed their distraction limit during a study block.`}
                      </p>
                    </div>
                  </div>
                  <span className={`text-xs font-bold px-2 py-1 rounded-full ${
                    isActioned ? 'bg-slate-100 text-slate-600' : 'bg-amber-100 text-amber-700 animate-pulse'
                  }`}>
                    {statusLabel(alert.status)}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4 text-xs text-slate-500">
                  <div>
                    <p className="font-semibold text-slate-700">Student</p>
                    <p>{alert.student?.fullName}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-700">Channel</p>
                    <p>{alert.channel}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-700">Time</p>
                    <p>{new Date(alert.createdAt).toLocaleString()}</p>
                  </div>
                </div>

                {!isActioned ? (
                  isCancellationRequest ? (
                    <button
                      type="button"
                      onClick={() => setSelectedRequest(alert)}
                      className="btn-primary w-full py-2.5"
                    >
                      <CalendarClock className="mr-2 h-4 w-4" />
                      Review cancellation
                    </button>
                  ) : (
                    <div className="flex gap-3">
                      <button
                        type="button"
                        onClick={() => respond(alert.id, 'DISMISS')}
                        className="flex-1 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold hover:bg-slate-50 transition-colors flex items-center justify-center gap-2"
                      >
                        <X className="w-4 h-4" /> Dismiss
                      </button>
                      <button
                        type="button"
                        onClick={() => respond(alert.id, 'CONFIRM_BLOCK')}
                        className="flex-1 py-2.5 rounded-lg bg-red-600 text-white font-semibold hover:bg-red-700 transition-colors flex items-center justify-center gap-2 shadow-lg shadow-red-200"
                      >
                        <Lock className="w-4 h-4" /> Confirm Temporary Block
                      </button>
                    </div>
                  )
                ) : (
                  <div className="flex items-center gap-2 text-sm">
                    <span className="text-green-600 flex items-center gap-1">
                      <CheckCircle2 className="w-4 h-4" />
                      {alert.guardianAction === 'APPROVE_CANCEL'
                        ? 'Cancellation approved; window cancelled'
                        : alert.guardianAction === 'REJECT_CANCEL'
                          ? 'Cancellation declined; window remains scheduled'
                          : alert.guardianAction === 'DISMISS'
                            ? 'Dismissed'
                            : alert.guardianAction === 'CONFIRM_BLOCK'
                              ? 'Temporary Block Confirmed'
                              : 'Released'}
                    </span>
                    <span className="text-slate-400">
                      Responded {new Date(alert.respondedAt).toLocaleTimeString()}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {selectedRequest && selectedRequest.status !== 'ACTIONED' && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancellation-dialog-title"
            className="card w-full max-w-lg"
          >
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-semibold uppercase tracking-wider text-amber-700">Guardian approval</p>
                <h2 id="cancellation-dialog-title" className="mt-1 text-xl font-bold text-slate-900">
                  Review cancellation request
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close cancellation request"
                onClick={() => setSelectedRequest(null)}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-slate-600">
              {selectedRequest.student?.fullName} asked to cancel this scheduled study window.
              It will remain scheduled unless you approve.
            </p>
            <div className="my-5 rounded-lg bg-slate-50 p-4 text-sm">
              <p className="font-semibold text-slate-900">
                {selectedRequest.block?.mode === 'HARD_COPY' ? 'Hard Copy' : 'Soft Copy'} study window
              </p>
              <p className="mt-1 text-slate-600">
                Starts {new Date(selectedRequest.block?.startTime).toLocaleString()}
              </p>
              <p className="text-slate-600">
                Ends {new Date(selectedRequest.block?.endTime).toLocaleString()}
              </p>
            </div>

            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => respond(selectedRequest.id, 'REJECT_CANCEL')}
                className="btn-outline"
              >
                Keep window scheduled
              </button>
              <button
                type="button"
                onClick={() => respond(selectedRequest.id, 'APPROVE_CANCEL')}
                className="btn-danger"
              >
                Approve cancellation
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
