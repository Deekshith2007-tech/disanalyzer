import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { toast } from 'react-hot-toast';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  Link2,
  Lock,
  MonitorUp,
  Play,
  ShieldCheck,
  Smartphone,
  UploadCloud,
  X,
} from 'lucide-react';
import { extractYouTubeVideoId } from '../utils/youtube';
import { useScreenShare } from '../context/ScreenShareContext';

const INITIAL_FORM = {
  guardianId: '',
  mode: 'SOFT_COPY',
  startTime: '',
  endTime: '',
  graceLimitMinutes: '5',
};

function getErrorMessage(error, fallback) {
  return error.response?.data?.message || error.message || fallback;
}

function formatFileSize(size) {
  if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

async function hashPdf(file) {
  if (!window.crypto?.subtle) {
    throw new Error('Secure PDF hashing is not available in this browser.');
  }

  const digest = await window.crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export default function Schedule() {
  const { user } = useAuth();
  const {
    socketReady,
    preparedBlockId,
    preparingBlockId,
    prepareError,
    prepareScreenShare,
    shareStatus,
    startScreenShare,
    stopSharing,
  } = useScreenShare();
  const [blocks, setBlocks] = useState([]);
  const [form, setForm] = useState(INITIAL_FORM);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [guardians, setGuardians] = useState([]);
  const [pdfFile, setPdfFile] = useState(null);
  const [studyUrl, setStudyUrl] = useState('');
  const pdfInputRef = useRef(null);

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    const refreshInterval = window.setInterval(loadData, 15000);
    return () => window.clearInterval(refreshInterval);
  }, []);

  const loadData = async () => {
    try {
      const [blocksResponse, guardiansResponse] = await Promise.all([
        api.get('/study-blocks'),
        api.get('/auth/linked-guardians'),
      ]);
      const linkedGuardians = guardiansResponse.data.guardians || [];

      setBlocks(blocksResponse.data.blocks || []);
      setGuardians(linkedGuardians);
      setForm((current) => ({
        ...current,
        guardianId: current.guardianId || linkedGuardians[0]?.id || '',
      }));
    } catch (error) {
      setBlocks([]);
      setGuardians([]);
      toast.error(getErrorMessage(error, 'Unable to load your study schedule.'));
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (event) => {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  };

  const handlePdfChange = (event) => {
    const file = event.target.files?.[0];
    if (!file) {
      setPdfFile(null);
      return;
    }

    if (!file.name.toLowerCase().endsWith('.pdf') || file.size === 0) {
      toast.error('Choose a non-empty PDF file.');
      event.target.value = '';
      setPdfFile(null);
      return;
    }

    setPdfFile(file);
  };

  const clearPdf = () => {
    setPdfFile(null);
    if (pdfInputRef.current) pdfInputRef.current.value = '';
  };

  const createBlock = async (event) => {
    event.preventDefault();

    if (!form.guardianId) {
      toast.error('Link a guardian before scheduling a focus window.');
      return;
    }
    if (new Date(form.endTime) <= new Date(form.startTime)) {
      toast.error('The end time must be after the start time.');
      return;
    }

    const normalizedUrl = studyUrl.trim();
    const videoId = normalizedUrl ? extractYouTubeVideoId(normalizedUrl) : null;

    if (form.mode === 'SOFT_COPY' && !pdfFile && !normalizedUrl) {
      toast.error('Choose a PDF or add a YouTube study URL.');
      return;
    }
    if (normalizedUrl && !videoId) {
      toast.error('Enter a valid YouTube study URL.');
      return;
    }

    setSubmitting(true);
    try {
      const pdfHash = form.mode === 'SOFT_COPY' && pdfFile ? await hashPdf(pdfFile) : null;
      const blockResponse = await api.post('/study-blocks', {
        guardianId: form.guardianId,
        mode: form.mode,
        startTime: form.startTime,
        endTime: form.endTime,
        graceLimitMinutes: parseInt(form.graceLimitMinutes, 10) || 5,
      });
      const blockId = blockResponse.data.block.id;
      const guardianEmailSent = blockResponse.data.notification?.emailSent;
      const verificationRequests = [];
      let videoPendingReview = false;

      if (form.mode === 'SOFT_COPY') {
        if (pdfFile && pdfHash) {
          verificationRequests.push(api.post('/verifications/pdf', {
            blockId,
            fileName: pdfFile.name,
            fileSize: pdfFile.size,
            fileHash: pdfHash,
          }));
        }
        if (videoId) {
          verificationRequests.push(
            api.post('/verifications/youtube', { blockId, videoId }).then(({ data }) => {
              videoPendingReview = !data.approved;
            })
          );
        }
      } else {
        verificationRequests.push(
          api.post('/verifications/hard-copy-declaration', { blockId })
        );
      }

      const verificationResults = await Promise.allSettled(verificationRequests);
      const failedVerification = verificationResults.find((result) => result.status === 'rejected');

      if (failedVerification) {
        toast.error(
          `Focus window created, but study material registration failed: ${
            getErrorMessage(failedVerification.reason, 'Please try again.')
          }`
        );
      } else if (!guardianEmailSent) {
        const reason = blockResponse.data.notification?.reason;
        const emailMessage = reason === 'email_notifications_disabled'
          ? 'The guardian has disabled email notifications.'
          : reason === 'guardian_email_missing'
            ? 'The guardian account has no email address.'
            : 'Check the email service configuration.';
        toast.error(`Focus window created, but the guardian was not emailed. ${emailMessage}`);
      } else if (videoPendingReview) {
        toast.success('Focus window scheduled. The video was submitted for review.');
      } else {
        toast.success('Focus window scheduled and guardian notified by email.');
      }

      setForm((current) => ({
        ...INITIAL_FORM,
        guardianId: current.guardianId,
      }));
      setPdfFile(null);
      setStudyUrl('');
      if (pdfInputRef.current) pdfInputRef.current.value = '';
      await loadData();
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to schedule focus window.'));
    } finally {
      setSubmitting(false);
    }
  };

  const cancelBlock = async (blockId) => {
    try {
      const response = await api.post(`/study-blocks/${blockId}/cancel`);
      if (response.data.emailSent) {
        toast.success('Cancellation request emailed to the guardian for approval.');
      } else {
        toast.error('Request recorded, but the guardian email could not be sent. They can still review it in Alerts.');
      }
      await loadData();
    } catch (error) {
      toast.error(getErrorMessage(error, 'Unable to cancel this focus window.'));
    }
  };

  const activeBlock = blocks.find((block) => (
    ['ACTIVE', 'WARNING', 'LOCKED'].includes(block.status) &&
    new Date(block.startTime) <= new Date() &&
    new Date(block.endTime) > new Date()
  ));

  useEffect(() => {
    if (activeBlock) prepareScreenShare(activeBlock.id);
  }, [activeBlock?.id, prepareScreenShare]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-brand-600" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-semibold uppercase tracking-wider text-brand-700">Focus planning</p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">Study Schedule</h1>
        <p className="mt-1 text-slate-600">
          Create a focused study window and choose the material you will use.
        </p>
      </header>

      {activeBlock && (
        <section className="card border-brand-200 bg-brand-50">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="flex items-center gap-2 font-bold text-slate-900">
                <MonitorUp className="h-5 w-5 text-brand-700" />
                Share your screen with your guardian
              </h2>
              <p className="mt-1 max-w-3xl text-sm text-slate-700">
                Screen sharing is available now that this focus window has started. Choose what to
                share in the browser prompt. Your guardian must accept before the screen is sent,
                and you can stop sharing at any time.
              </p>
              {shareStatus === 'waiting' && (
                <p className="mt-2 text-sm font-medium text-brand-800">
                  Waiting for your guardian to accept the viewing request.
                </p>
              )}
            </div>
            {shareStatus === 'idle' ? (
              <button
                type="button"
                className="btn-primary shrink-0"
                disabled={
                  !socketReady ||
                  preparedBlockId !== activeBlock.id ||
                  shareStatus === 'starting'
                }
                onClick={() => startScreenShare(activeBlock.id)}
              >
                <MonitorUp className="mr-2 h-4 w-4" />
                {preparingBlockId === activeBlock.id ? 'Preparing…' : 'Share screen'}
              </button>
            ) : (
              <button type="button" className="btn-outline shrink-0" onClick={() => stopSharing()}>
                Stop sharing
              </button>
            )}
          </div>
          {!socketReady && (
            <p className="mt-3 text-sm text-amber-800">
              Secure connection unavailable. Refresh the page before starting screen sharing.
            </p>
          )}
          {prepareError && (
            <p className="mt-3 text-sm text-red-700">{prepareError}</p>
          )}
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <section className="card">
          <div className="mb-6 flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
              <Calendar className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">Create a focus window</h2>
              <p className="mt-1 text-sm text-slate-500">
                Set the time, select a study mode, and register your study material.
              </p>
            </div>
          </div>

          {guardians.length === 0 ? (
            <div className="mb-6 flex gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" />
              <p>A verified guardian link is required before you can schedule a focus window.</p>
            </div>
          ) : (
            <div className="mb-6 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Your verified guardian link is active.
            </div>
          )}

          <form onSubmit={createBlock} className="space-y-6">
            <div>
              <label className="label" htmlFor="guardianId">Guardian</label>
              <select
                id="guardianId"
                className="input"
                name="guardianId"
                value={form.guardianId}
                onChange={handleChange}
                required
                disabled={guardians.length === 0}
              >
                <option value="">Select a linked guardian</option>
                {guardians.map((guardian) => (
                  <option key={guardian.id} value={guardian.id}>{guardian.fullName}</option>
                ))}
              </select>
            </div>

            <fieldset>
              <legend className="label">Choose a study mode</legend>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  aria-pressed={form.mode === 'SOFT_COPY'}
                  onClick={() => setForm((current) => ({ ...current, mode: 'SOFT_COPY' }))}
                  className={`rounded-xl border-2 p-4 text-left transition-colors ${
                    form.mode === 'SOFT_COPY'
                      ? 'border-brand-600 bg-brand-50 ring-2 ring-brand-100'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <span className={`mb-3 flex h-10 w-10 items-center justify-center rounded-lg ${
                    form.mode === 'SOFT_COPY' ? 'bg-white text-brand-700' : 'bg-slate-100 text-slate-600'
                  }`}>
                    <BookOpen className="h-5 w-5" />
                  </span>
                  <span className="block font-semibold text-slate-900">Soft Copy</span>
                  <span className="mt-1 block text-sm text-slate-600">
                    Digital material such as a PDF or study video.
                  </span>
                </button>

                <button
                  type="button"
                  aria-pressed={form.mode === 'HARD_COPY'}
                  onClick={() => setForm((current) => ({ ...current, mode: 'HARD_COPY' }))}
                  className={`rounded-xl border-2 p-4 text-left transition-colors ${
                    form.mode === 'HARD_COPY'
                      ? 'border-brand-600 bg-brand-50 ring-2 ring-brand-100'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <span className={`mb-3 flex h-10 w-10 items-center justify-center rounded-lg ${
                    form.mode === 'HARD_COPY' ? 'bg-white text-brand-700' : 'bg-slate-100 text-slate-600'
                  }`}>
                    <Smartphone className="h-5 w-5" />
                  </span>
                  <span className="block font-semibold text-slate-900">Hard Copy</span>
                  <span className="mt-1 block text-sm text-slate-600">
                    Physical textbook, notebook, or printed notes.
                  </span>
                </button>
              </div>
            </fieldset>

            {form.mode === 'SOFT_COPY' ? (
              <fieldset className="space-y-3">
                <legend className="label">Add your study material</legend>
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-slate-200 p-4">
                    <div className="mb-3 flex items-center gap-2">
                      <FileText className="h-5 w-5 text-brand-700" />
                      <h3 className="font-semibold text-slate-900">Study from a PDF</h3>
                    </div>
                    <label className="flex min-h-28 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-center transition-colors hover:border-brand-400 hover:bg-brand-50">
                      <input
                        ref={pdfInputRef}
                        type="file"
                        accept=".pdf,application/pdf"
                        className="sr-only"
                        onChange={handlePdfChange}
                      />
                      <UploadCloud className="mb-2 h-6 w-6 text-slate-500" />
                      <span className="text-sm font-medium text-slate-800">
                        {pdfFile ? 'Choose a different PDF' : 'Choose a PDF from your device'}
                      </span>
                      <span className="mt-1 text-xs text-slate-500">PDF files only</span>
                    </label>
                    {pdfFile && (
                      <div className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-slate-50 p-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-800">{pdfFile.name}</p>
                          <p className="text-xs text-slate-500">{formatFileSize(pdfFile.size)}</p>
                        </div>
                        <button
                          type="button"
                          onClick={clearPdf}
                          aria-label="Remove selected PDF"
                          className="rounded-md p-2 text-slate-500 hover:bg-white hover:text-red-600"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-slate-200 p-4">
                    <div className="mb-3 flex items-center gap-2">
                      <Link2 className="h-5 w-5 text-brand-700" />
                      <h3 className="font-semibold text-slate-900">Study from a URL</h3>
                    </div>
                    <label className="label" htmlFor="studyUrl">YouTube study video</label>
                    <input
                      id="studyUrl"
                      className="input"
                      type="url"
                      inputMode="url"
                      placeholder="https://www.youtube.com/watch?v=..."
                      value={studyUrl}
                      onChange={(event) => setStudyUrl(event.target.value)}
                    />
                    <p className="mt-2 text-xs text-slate-500">
                      Video details are checked for study-related content.
                    </p>
                  </div>
                </div>
                <p className="text-xs leading-5 text-slate-500">
                  Add a PDF, a video URL, or both. Your PDF stays on this device; only its name and
                  SHA-256 fingerprint are recorded.
                </p>
              </fieldset>
            ) : (
              <div className="flex gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <BookOpen className="mt-0.5 h-5 w-5 shrink-0 text-slate-600" />
                <div>
                  <h3 className="font-semibold text-slate-900">Physical study session</h3>
                  <p className="mt-1 text-sm leading-5 text-slate-600">
                    You’ll confirm that you’re using printed books or notes. Digital study material
                    is not needed for this mode.
                  </p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="label" htmlFor="startTime">Start date and time</label>
                <input
                  id="startTime"
                  className="input"
                  name="startTime"
                  type="datetime-local"
                  value={form.startTime}
                  onChange={handleChange}
                  required
                />
              </div>
              <div>
                <label className="label" htmlFor="endTime">End date and time</label>
                <input
                  id="endTime"
                  className="input"
                  name="endTime"
                  type="datetime-local"
                  min={form.startTime || undefined}
                  value={form.endTime}
                  onChange={handleChange}
                  required
                />
              </div>
            </div>

            <div>
              <label className="label" htmlFor="graceLimitMinutes">Distraction grace period</label>
              <div className="relative">
                <input
                  id="graceLimitMinutes"
                  className="input pr-24"
                  name="graceLimitMinutes"
                  type="number"
                  min="1"
                  max="60"
                  value={form.graceLimitMinutes}
                  onChange={handleChange}
                />
                <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-sm text-slate-500">
                  minutes
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Time allowed before a distraction warning is issued.
              </p>
            </div>

            <button
              type="submit"
              className="btn-primary w-full py-3"
              disabled={submitting || guardians.length === 0}
            >
              <Play className="mr-2 h-4 w-4" />
              {submitting ? 'Creating focus window…' : 'Schedule focus window'}
            </button>
          </form>
        </section>

        <section className="card">
          <div className="mb-6 flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">Upcoming and active</h2>
              <p className="mt-1 text-sm text-slate-500">Review or cancel a scheduled focus window.</p>
            </div>
          </div>

          {blocks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 py-12 text-center">
              <Calendar className="mx-auto mb-3 h-10 w-10 text-slate-300" />
              <p className="font-medium text-slate-700">No focus windows yet</p>
              <p className="mt-1 text-sm text-slate-500">Your scheduled sessions will appear here.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {blocks.map((block) => {
                const startDate = new Date(block.startTime);
                const endDate = new Date(block.endTime);
                const cancellationRequest = block.alerts?.find(
                  (alert) => alert.kind === 'CANCELLATION_REQUEST'
                );

                return (
                  <article key={block.id} className="rounded-xl border border-slate-200 p-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900">
                          {block.mode === 'SOFT_COPY' ? 'Soft Copy session' : 'Hard Copy session'}
                        </p>
                        <p className="mt-1 text-sm text-slate-500">
                          {startDate.toLocaleDateString()} ·{' '}
                          {startDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          {' '}–{' '}
                          {endDate.toLocaleDateString() !== startDate.toLocaleDateString()
                            ? `${endDate.toLocaleDateString()} · `
                            : ''}
                          {endDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </p>
                      </div>
                      <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${
                        block.status === 'LOCKED' ? 'bg-red-100 text-red-700' :
                        block.status === 'WARNING' ? 'bg-amber-100 text-amber-700' :
                        block.status === 'ACTIVE' ? 'bg-brand-100 text-brand-700' :
                        'bg-slate-100 text-slate-700'
                      }`}>
                        {block.status}
                      </span>
                    </div>
                    {cancellationRequest && (
                      <p className="mt-3 text-sm font-medium text-amber-700">
                        Awaiting guardian approval
                        {cancellationRequest.status === 'FAILED' && ' · email delivery failed'}
                      </p>
                    )}
                    {block.status === 'SCHEDULED' && block.studentId === user.id && !cancellationRequest && (
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm('Send a cancellation request to your guardian?')) {
                            cancelBlock(block.id);
                          }
                        }}
                        className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-red-600 hover:text-red-700"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        Request cancellation
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <section className="card">
        <div className="mb-4 flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-brand-700" />
          <h2 className="font-bold text-slate-900">Automatic release</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-lg border border-slate-100 bg-slate-50 p-4">
            <p className="mb-2 text-sm font-semibold text-slate-900">01 · Plan</p>
            <p className="text-sm text-slate-600">Choose your study mode and set a start and end time.</p>
          </div>
          <div className="rounded-lg border border-slate-100 bg-slate-50 p-4">
            <p className="mb-2 text-sm font-semibold text-slate-900">02 · Focus</p>
            <p className="text-sm text-slate-600">Restrictions activate when your scheduled window begins.</p>
          </div>
          <div className="rounded-lg border border-slate-100 bg-slate-50 p-4">
            <p className="mb-2 text-sm font-semibold text-slate-900">03 · Resume</p>
            <p className="text-sm text-slate-600">Restrictions are released automatically at the end time.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
