import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { toast } from 'react-hot-toast';
import {
  BookOpen,
  FileText,
  Film,
  Smartphone,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { extractYouTubeVideoId } from '../utils/youtube';

const STUDY_KEYWORDS = [
  'lecture', 'tutorial', 'course', 'lesson', 'study', 'education', 'explained',
  'how to', 'math', 'physics', 'chemistry', 'biology', 'history', 'literature',
  'exam', 'revision', 'notes', 'class', 'university', 'school',
];

export default function Verification() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('youtube');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [pdfHash, setPdfHash] = useState('');
  const [pdfName, setPdfName] = useState('');
  const [verifications, setVerifications] = useState([]);
  const [loading, setLoading] = useState(false);

  const verifyYouTube = async (e) => {
    e.preventDefault();
    const videoId = extractYouTubeVideoId(youtubeUrl);
    if (!videoId) {
      toast.error('Please enter a valid YouTube URL');
      return;
    }
    setLoading(true);
    try {
      const res = await api.post('/verifications/youtube', {
        blockId: 'temp-block-id', // In real flow, this links to an active block
        videoId,
      });
      setVerifications((prev) => [res.data.verification, ...prev]);
      toast.success(res.data.approved ? 'Video approved as study content' : 'Video pending review');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Verification failed');
    } finally {
      setLoading(false);
    }
  };

  const verifyPDF = async (e) => {
    e.preventDefault();
    if (!pdfHash) {
      toast.error('Please provide a file hash');
      return;
    }
    setLoading(true);
    try {
      const res = await api.post('/verifications/pdf', {
        blockId: 'temp-block-id',
        fileName: pdfName,
        fileHash: pdfHash,
      });
      setVerifications((prev) => [res.data.verification, ...prev]);
      toast.success('PDF verified (hash logged)');
    } catch (err) {
      toast.error(err.response?.data?.message || 'PDF verification failed');
    } finally {
      setLoading(false);
    }
  };

  const declareHardCopy = async () => {
    setLoading(true);
    try {
      const res = await api.post('/verifications/hard-copy-declaration', {
        blockId: 'temp-block-id',
      });
      setVerifications((prev) => [res.data.verification, ...prev]);
      toast.success('Hard copy mode declared');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Declaration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Study Mode Verification</h1>
        <p className="text-slate-600">
          Prove what you're studying so you can't fake "studying" while opening entertainment.
        </p>
      </div>

      <div className="flex gap-2 mb-6">
        <button
          onClick={() => setActiveTab('youtube')}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
            activeTab === 'youtube'
              ? 'bg-brand-600 text-white'
              : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
          }`}
        >
          📺 YouTube Check
        </button>
        <button
          onClick={() => setActiveTab('pdf')}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
            activeTab === 'pdf'
              ? 'bg-brand-600 text-white'
              : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
          }`}
        >
          📄 PDF / Notes Check
        </button>
        <button
          onClick={() => setActiveTab('hardcopy')}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
            activeTab === 'hardcopy'
              ? 'bg-brand-600 text-white'
              : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
          }`}
        >
          📖 Hard Copy Declaration
        </button>
      </div>

      {/* YouTube Tab */}
      {activeTab === 'youtube' && (
        <div className="card">
          <div className="flex items-center gap-2 mb-4">
            <Film className="w-5 h-5 text-brand-600" />
            <h3 className="font-bold text-slate-900">YouTube / Video Verification</h3>
          </div>
          <p className="text-sm text-slate-600 mb-4">
            We inspect the video title, description, and metadata for study-related keywords before approving.
          </p>
          <form onSubmit={verifyYouTube} className="space-y-4">
            <div>
              <label className="label">YouTube Video URL</label>
              <input
                className="input"
                type="url"
                placeholder="https://www.youtube.com/watch?v=..."
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
                required
              />
            </div>
            <button type="submit" className="btn-primary w-full py-3" disabled={loading}>
              {loading ? 'Verifying...' : 'Verify Video Content'}
            </button>
          </form>
          <div className="mt-6 p-4 rounded-lg bg-slate-50 border border-slate-100">
            <h4 className="font-semibold text-slate-900 mb-2">Study keywords we look for:</h4>
            <div className="flex flex-wrap gap-2">
              {STUDY_KEYWORDS.map((kw) => (
                <span key={kw} className="text-xs px-2 py-1 rounded bg-slate-200 text-slate-600">
                  #{kw}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* PDF Tab */}
      {activeTab === 'pdf' && (
        <div className="card">
          <div className="flex items-center gap-2 mb-4">
            <FileText className="w-5 h-5 text-brand-600" />
            <h3 className="font-bold text-slate-900">PDF / Notes Verification</h3>
          </div>
          <p className="text-sm text-slate-600 mb-4">
            Select or upload the PDF/notes file you claim to be reading. Only the SHA-256 hash and metadata are logged — the file stays on your device unless you choose to store it.
          </p>
          <form onSubmit={verifyPDF} className="space-y-4">
            <div>
              <label className="label">File Name</label>
              <input
                className="input"
                placeholder="notes_chapter1.pdf"
                value={pdfName}
                onChange={(e) => setPdfName(e.target.value)}
              />
            </div>
            <div>
              <label className="label">SHA-256 File Hash</label>
              <div className="relative">
                <input
                  className="input pr-10"
                  placeholder="Compute hash locally..."
                  value={pdfHash}
                  onChange={(e) => setPdfHash(e.target.value)}
                />
                <button
                  type="button"
                  className="absolute right-2 top-2 text-xs bg-slate-200 text-slate-700 px-2 py-1 rounded hover:bg-slate-300"
                  onClick={() => {
                    // Demo: generate a placeholder hash
                    setPdfHash('sha256:' + Math.random().toString(36).substring(2, 15));
                  }}
                >
                  Demo Hash
                </button>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                In production, compute this hash client-side before upload. We never store the full PDF by default.
              </p>
            </div>
            <button type="submit" className="btn-primary w-full py-3" disabled={loading}>
              {loading ? 'Verifying...' : 'Register PDF for Study Block'}
            </button>
          </form>
        </div>
      )}

      {/* Hard Copy Tab */}
      {activeTab === 'hardcopy' && (
        <div className="card">
          <div className="flex items-center gap-2 mb-4">
            <Smartphone className="w-5 h-5 text-brand-600" />
            <h3 className="font-bold text-slate-900">Hard Copy Mode Declaration</h3>
          </div>
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-6 mb-6">
            <h4 className="font-bold text-amber-900 mb-2">⚠️ Important</h4>
            <p className="text-amber-800 text-sm">
              In Hard Copy mode, you declare you're studying from physical books. If you open YouTube, Instagram, games, or other non-study apps during this window, it's treated as a violation and triggers temporary blocking.
            </p>
          </div>
          <button
            onClick={declareHardCopy}
            className="btn-success w-full py-3" disabled={loading}
          >
            {loading ? 'Declaring...' : <><ShieldCheck className="w-4 h-4 mr-2" /> Declare Hard Copy Study</>}
          </button>
        </div>
      )}

      {/* Verification History */}
      {verifications.length > 0 && (
        <div className="card">
          <h3 className="font-bold text-lg text-slate-900 mb-4">Verification History</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="pb-3 text-sm font-semibold text-slate-500">Type</th>
                  <th className="pb-3 text-sm font-semibold text-slate-500">Reference</th>
                  <th className="pb-3 text-sm font-semibold text-slate-500">Status</th>
                </tr>
              </thead>
              <tbody>
                {verifications.map((v) => (
                  <tr key={v.id} className="border-b border-slate-100">
                    <td className="py-3 text-sm">
                      {v.type === 'YOUTUBE' ? (
                        <span className="flex items-center gap-2"><Film className="w-3 h-3" /> YouTube</span>
                      ) : v.type === 'PDF' ? (
                        <span className="flex items-center gap-2"><FileText className="w-3 h-3" /> PDF</span>
                      ) : (
                        <span className="flex items-center gap-2"><Smartphone className="w-3 h-3" /> Hard Copy</span>
                      )}
                    </td>
                    <td className="py-3 text-sm text-slate-600 truncate" maxWidth="200">{v.referenceId}</td>
                    <td className="py-3 text-sm">
                      <span className={`px-2 py-1 rounded text-xs font-bold ${
                        v.status === 'APPROVED' ? 'bg-green-100 text-green-700' :
                        v.status === 'REJECTED' ? 'bg-red-100 text-red-700' :
                        'bg-yellow-100 text-yellow-700'
                      }`}>{v.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
