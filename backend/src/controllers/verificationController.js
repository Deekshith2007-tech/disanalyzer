const { prisma } = require('../config/db');
const { AppError } = require('../middleware/error');
const crypto = require('crypto');
const { redis } = require('../config/db');

/** POST /api/verifications/youtube - submit a YouTube video for verification */
async function verifyYouTube(req, res, next) {
  try {
    const { blockId, videoId } = req.body;
    const studentId = req.user.id;

    if (!blockId || !videoId) {
      throw new AppError('blockId and videoId required', 400);
    }

    const block = await prisma.studyBlock.findUnique({ where: { id: blockId } });
    if (!block) throw new AppError('Block not found', 404);
    if (block.studentId !== studentId) throw new AppError('Not authorized', 403);
    if (block.mode !== 'SOFT_COPY') {
      throw new AppError('YouTube verification applies to Soft Copy mode', 400);
    }

    // Fetch video metadata from YouTube Data API
    let metadata = {};
    let approved = false;
    let reason = '';

    try {
      const YOUTUBE_API_KEY = process.env.YOUTUBE_API_KEY;
      if (YOUTUBE_API_KEY) {
        const url = `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${encodeURIComponent(videoId)}&key=${YOUTUBE_API_KEY}`;
        const ytRes = await fetch(url);
        const ytData = await ytRes.json();

        if (ytData.items && ytData.items[0]) {
          const snippet = ytData.items[0].snippet;
          metadata = {
            title: snippet.title,
            description: snippet.description,
            channelTitle: snippet.channelTitle,
            publishedAt: snippet.publishedAt,
            videoId,
          };

          const studyKeywords = [
            'lecture', 'tutorial', 'course', 'lesson', 'study', 'education',
            'explained', 'how to', 'math', 'physics', 'chemistry', 'biology',
            'history', 'literature', 'exam', 'revision', 'notes', 'class',
          ];
          const text = (snippet.title + ' ' + snippet.description).toLowerCase();
          const keywordHits = studyKeywords.filter((k) => text.includes(k));
          approved = keywordHits.length > 0;
          reason = keywordHits.length > 0
            ? `Matched study keywords: ${keywordHits.join(', ')}`
            : 'No study-related keywords found';
        } else {
          reason = 'Video not found';
        }
      } else {
        reason = 'YouTube API key not configured - manual approval required';
      }
    } catch (err) {
      reason = 'Failed to fetch YouTube metadata';
    }

    const verification = await prisma.verification.create({
      data: {
        blockId,
        studentId,
        type: 'YOUTUBE',
        referenceId: videoId,
        status: approved ? 'APPROVED' : 'PENDING',
        metadata,
      },
    });

    res.json({
      success: true,
      verification,
      approved,
      reason,
    });
  } catch (err) {
    next(err);
  }
}

/** POST /api/verifications/pdf - submit PDF metadata + hash for verification */
async function verifyPDF(req, res, next) {
  try {
    const { blockId, fileName, fileSize, fileHash, pageCount } = req.body;
    const studentId = req.user.id;

    if (!blockId || !fileHash) {
      throw new AppError('blockId and fileHash required', 400);
    }

    const block = await prisma.studyBlock.findUnique({ where: { id: blockId } });
    if (!block) throw new AppError('Block not found', 404);
    if (block.studentId !== studentId) throw new AppError('Not authorized', 403);
    if (block.mode !== 'SOFT_COPY') {
      throw new AppError('PDF verification applies to Soft Copy mode', 400);
    }

    const verification = await prisma.verification.create({
      data: {
        blockId,
        studentId,
        type: 'PDF',
        referenceId: fileHash,
        status: 'APPROVED',
        metadata: {
          fileName,
          fileSize: fileSize || null,
          fileHash,
          pageCount: pageCount || null,
          uploadedAt: new Date().toISOString(),
        },
      },
    });

    res.json({ success: true, verification, message: 'PDF verified (hash logged, file not stored)' });
  } catch (err) {
    next(err);
  }
}

/** POST /api/verifications/hard-copy-declaration - declare hard copy study */
async function declareHardCopy(req, res, next) {
  try {
    const { blockId } = req.body;
    const studentId = req.user.id;

    if (!blockId) throw new AppError('blockId required', 400);

    const block = await prisma.studyBlock.findUnique({ where: { id: blockId } });
    if (!block) throw new AppError('Block not found', 404);
    if (block.studentId !== studentId) throw new AppError('Not authorized', 403);
    if (block.mode !== 'HARD_COPY') {
      throw new AppError('Hard copy declaration applies to Hard Copy mode', 400);
    }

    const verification = await prisma.verification.create({
      data: {
        blockId,
        studentId,
        type: 'HARD_COPY_DECLARATION',
        referenceId: `hardcopy-${blockId}`,
        status: 'APPROVED',
        metadata: { declaredAt: new Date().toISOString() },
      },
    });

    res.json({ success: true, verification, message: 'Hard copy mode declared' });
  } catch (err) {
    next(err);
  }
}

/** GET /api/verifications/block/:blockId - verifications for a block */
async function listVerifications(req, res, next) {
  try {
    const { blockId } = req.params;
    const verifications = await prisma.verification.findMany({
      where: { blockId },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, verifications });
  } catch (err) {
    next(err);
  }
}

/** Utility: compute SHA-256 hash of a file buffer (used by client or server) */
function computeHash(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

module.exports = {
  verifyYouTube,
  verifyPDF,
  declareHardCopy,
  listVerifications,
  computeHash,
};
