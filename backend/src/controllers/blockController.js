const { prisma, publishRedis } = require('../config/db');
const { AppError } = require('../middleware/error');
const {
  sendGuardianScheduleEmail,
  sendGuardianPageExitEmail,
  sendCancellationRequestEmail,
} = require('../services/sms');
const { createIceServers } = require('../services/screenShare');

/** GET /api/study-blocks/:id/screen-share/ice-servers */
async function getScreenShareIceServers(req, res, next) {
  try {
    const block = await prisma.studyBlock.findUnique({
      where: { id: req.params.id },
      select: {
        id: true,
        studentId: true,
        guardianId: true,
        status: true,
        startTime: true,
        endTime: true,
      },
    });

    if (!block) throw new AppError('Study block not found', 404);
    if (!block.guardianId) throw new AppError('A linked guardian is required', 400);

    const isStudent = req.user.role === 'STUDENT' && block.studentId === req.user.id;
    const isGuardian = req.user.role === 'GUARDIAN' && block.guardianId === req.user.id;
    if (!isStudent && !isGuardian) throw new AppError('Not authorized', 403);

    const link = await prisma.guardianLink.findFirst({
      where: {
        studentId: block.studentId,
        guardianId: block.guardianId,
        status: 'VERIFIED',
      },
    });
    if (!link) throw new AppError('Not authorized', 403);

    const now = new Date();
    if (
      !['ACTIVE', 'WARNING', 'LOCKED'].includes(block.status) ||
      block.startTime > now ||
      block.endTime <= now
    ) {
      throw new AppError('Screen sharing is only available during an active focus window', 409);
    }

    res.json({
      success: true,
      iceServers: createIceServers(req.user.id),
      iceTransportPolicy: 'relay',
    });
  } catch (err) {
    next(err);
  }
}

/** POST /api/study-blocks/page-hidden */
async function reportPageHidden(req, res, next) {
  try {
    const now = new Date();
    const block = await prisma.studyBlock.findFirst({
      where: {
        studentId: req.user.id,
        status: { in: ['ACTIVE', 'WARNING', 'LOCKED'] },
        startTime: { lte: now },
        endTime: { gt: now },
      },
      orderBy: { startTime: 'desc' },
      include: {
        student: { select: { id: true, fullName: true } },
        guardian: {
          select: {
            id: true,
            email: true,
            emailNotificationsEnabled: true,
          },
        },
      },
    });

    if (!block?.guardian) {
      res.json({ success: true, notified: false, reason: 'no_active_guardian' });
      return;
    }

    const guardianLink = await prisma.guardianLink.findFirst({
      where: {
        studentId: req.user.id,
        guardianId: block.guardianId,
        status: 'VERIFIED',
      },
      select: { id: true },
    });
    if (!guardianLink) {
      throw new AppError('A verified guardian link is required to send this alert', 409);
    }

    const alert = await prisma.alert.create({
      data: {
        blockId: block.id,
        studentId: req.user.id,
        guardianId: block.guardianId,
        kind: 'DISTRACTION',
        channel: 'EMAIL',
        status: 'FAILED',
      },
    });
    const emailResult = await sendGuardianPageExitEmail(block.guardian);
    if (!emailResult.success) {
      console.warn(
        `[Email] Page-exit alert ${alert.id} was not sent: ${emailResult.reason}`
      );
      res.status(502).json({
        success: false,
        message: 'The parent email could not be sent.',
        reason: emailResult.reason,
        alertId: alert.id,
      });
      return;
    }

    await prisma.alert.update({
      where: { id: alert.id },
      data: { status: 'SENT' },
    });

    res.status(201).json({ success: true, notified: true, alertId: alert.id });
  } catch (err) {
    next(err);
  }
}

/** GET /api/study-blocks - list blocks (student sees own, guardian sees linked students') */
async function listBlocks(req, res, next) {
  try {
    const user = req.user;
    const { status, mode, limit = '50', cursor } = req.query;

    const where = {};
    if (user.role === 'STUDENT') {
      where.studentId = user.id;
    } else if (user.role === 'GUARDIAN') {
      // guardian sees blocks of linked students
      const links = await prisma.guardianLink.findMany({
        where: { guardianId: user.id, status: 'VERIFIED' },
        select: { studentId: true },
      });
      const studentIds = links.map((l) => l.studentId);
      if (studentIds.length === 0) {
        return res.json({ success: true, blocks: [], count: 0 });
      }
      where.studentId = { in: studentIds };
    }

    if (status) where.status = status;
    if (mode) where.mode = mode;

    const blocks = await prisma.studyBlock.findMany({
      where,
      orderBy: { startTime: 'desc' },
      take: parseInt(limit),
      ...(cursor && { skip: 1, cursor: { id: cursor } }),
      include: {
        student: { select: { id: true, fullName: true, email: true } },
        guardian: { select: { id: true, fullName: true } },
        alerts: {
          where: { kind: 'CANCELLATION_REQUEST', status: { not: 'ACTIONED' } },
          select: { id: true, kind: true, status: true },
        },
        _count: { select: { distractionEvents: true, verifications: true, alerts: true } },
      },
    });

    res.json({ success: true, blocks, count: blocks.length });
  } catch (err) {
    next(err);
  }
}

/** GET /api/study-blocks/:id */
async function getBlock(req, res, next) {
  try {
    const { id } = req.params;
    const block = await prisma.studyBlock.findUnique({
      where: { id },
      include: {
        student: { select: { id: true, fullName: true, email: true, phone: true } },
        guardian: { select: { id: true, fullName: true, email: true } },
        distractionEvents: { orderBy: { createdAt: 'desc' }, take: 50 },
        verifications: { orderBy: { checkedAt: 'desc' } },
        alerts: { orderBy: { createdAt: 'desc' } },
      },
    });

    if (!block) {
      throw new AppError('Study block not found', 404);
    }

    // Authorization: owner or linked guardian
    if (req.user.role === 'STUDENT' && block.studentId !== req.user.id) {
      throw new AppError('Not authorized', 403);
    }
    if (req.user.role === 'GUARDIAN') {
      const link = await prisma.guardianLink.findFirst({
        where: {
          guardianId: req.user.id,
          studentId: block.studentId,
          status: 'VERIFIED',
        },
      });
      if (!link) {
        throw new AppError('Not authorized to view this block', 403);
      }
    }

    res.json({ success: true, block });
  } catch (err) {
    next(err);
  }
}

/** POST /api/study-blocks - student creates a study block */
async function createBlock(req, res, next) {
  try {
    const { guardianId, mode, startTime, endTime, graceLimitMinutes } = req.body;
    const studentId = req.user.id;

    if (!guardianId) throw new AppError('Guardian must be linked before creating a block', 400);
    if (!startTime || !endTime) throw new AppError('startTime and endTime are required', 400);

    const start = new Date(startTime);
    const end = new Date(endTime);
    if (end <= start) throw new AppError('endTime must be after startTime', 400);

    // Verify guardian link exists & verified
    const link = await prisma.guardianLink.findFirst({
      where: { studentId, guardianId, status: 'VERIFIED' },
      include: {
        guardian: {
          select: { email: true, fullName: true, emailNotificationsEnabled: true },
        },
      },
    });
    if (!link) {
      throw new AppError('Guardian not linked or link not verified', 403);
    }

    // Check no overlapping active/blocked block for student
    const overlapping = await prisma.studyBlock.findFirst({
      where: {
        studentId,
        status: { in: ['SCHEDULED', 'ACTIVE', 'WARNING', 'LOCKED'] },
        OR: [
          { startTime: { lt: end }, endTime: { gt: start } },
        ],
      },
    });
    if (overlapping) {
      throw new AppError('You already have an active or scheduled block in this time range', 409);
    }

    const block = await prisma.studyBlock.create({
      data: {
        studentId,
        guardianId,
        mode: mode || 'SOFT_COPY',
        startTime: start,
        endTime: end,
        graceLimitMinutes: graceLimitMinutes || 5,
        status: 'SCHEDULED',
      },
      include: {
        student: { select: { id: true, fullName: true } },
        guardian: { select: { id: true, fullName: true } },
      },
    });

    // Publish to Redis channel so scheduler picks up immediately
    await publishRedis('disanalyzer:blocks', JSON.stringify({ action: 'created', blockId: block.id }));
    const emailResult = await sendGuardianScheduleEmail(link.guardian, block.student, block);

    res.status(201).json({
      success: true,
      message: 'Study block created',
      block,
      notification: {
        emailSent: emailResult.success,
        reason: emailResult.success ? null : emailResult.reason,
      },
    });
  } catch (err) {
    next(err);
  }
}

/** PATCH /api/study-blocks/:id - update/cancel a block (before start) */
async function updateBlock(req, res, next) {
  try {
    const { id } = req.params;
    const { mode, graceLimitMinutes, startTime, endTime, status } = req.body;

    const block = await prisma.studyBlock.findUnique({ where: { id } });
    if (!block) throw new AppError('Study block not found', 404);
    if (block.studentId !== req.user.id) throw new AppError('Not authorized', 403);
    if (block.status !== 'SCHEDULED') {
      throw new AppError('Only scheduled blocks can be modified', 400);
    }

    const updated = await prisma.studyBlock.update({
      where: { id },
      data: {
        ...(mode && { mode }),
        ...(graceLimitMinutes !== undefined && { graceLimitMinutes }),
        ...(startTime && { startTime: new Date(startTime) }),
        ...(endTime && { endTime: new Date(endTime) }),
        ...(status && { status }),
      },
    });

    res.json({ success: true, block: updated });
  } catch (err) {
    next(err);
  }
}

/** POST /api/study-blocks/:id/cancel */
async function cancelBlock(req, res, next) {
  try {
    const { id } = req.params;
    const block = await prisma.studyBlock.findUnique({
      where: { id },
      include: {
        student: { select: { id: true, fullName: true } },
        guardian: {
          select: { id: true, email: true, emailNotificationsEnabled: true },
        },
      },
    });
    if (!block) throw new AppError('Study block not found', 404);
    if (block.studentId !== req.user.id) throw new AppError('Not authorized', 403);
    if (block.status !== 'SCHEDULED') {
      throw new AppError('Only scheduled focus windows can be cancelled', 400);
    }
    if (!block.guardianId || !block.guardian) {
      throw new AppError('A linked guardian is required to approve cancellation', 400);
    }

    const pendingRequest = await prisma.alert.findFirst({
      where: {
        blockId: block.id,
        kind: 'CANCELLATION_REQUEST',
        status: { not: 'ACTIONED' },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (pendingRequest) {
      return res.status(202).json({
        success: true,
        message: 'Cancellation is already awaiting guardian approval',
        requestId: pendingRequest.id,
        emailSent: pendingRequest.status !== 'FAILED',
      });
    }

    const request = await prisma.alert.create({
      data: {
        blockId: block.id,
        studentId: block.studentId,
        guardianId: block.guardianId,
        kind: 'CANCELLATION_REQUEST',
        channel: 'EMAIL',
        status: 'SENT',
      },
    });
    const emailResult = await sendCancellationRequestEmail(
      block.guardian,
      block.student,
      block,
      request.id
    );
    if (!emailResult.success) {
      await prisma.alert.update({
        where: { id: request.id },
        data: { status: 'FAILED' },
      });
    }

    await publishRedis('disanalyzer:alerts', JSON.stringify({
      action: 'cancellation_request',
      alertId: request.id,
      blockId: block.id,
      studentId: block.studentId,
      guardianId: block.guardianId,
    }));

    res.status(202).json({
      success: true,
      message: 'Cancellation request sent to guardian',
      requestId: request.id,
      emailSent: emailResult.success,
      emailReason: emailResult.success ? null : emailResult.reason,
    });
  } catch (err) {
    next(err);
  }
}

/** GET /api/study-blocks/current/active - get currently active block for a student */
async function getActiveBlock(req, res, next) {
  try {
    const studentId = req.query.studentId || req.user.id;

    if (req.user.role === 'STUDENT' && studentId !== req.user.id) {
      throw new AppError('Not authorized', 403);
    }
    if (req.user.role === 'GUARDIAN') {
      const link = await prisma.guardianLink.findFirst({
        where: { guardianId: req.user.id, studentId, status: 'VERIFIED' },
      });
      if (!link) throw new AppError('Not authorized', 403);
    }

    const now = new Date();
    const block = await prisma.studyBlock.findFirst({
      where: {
        studentId,
        status: { in: ['ACTIVE', 'WARNING', 'LOCKED'] },
        startTime: { lte: now },
        endTime: { gt: now },
      },
      include: {
        student: { select: { id: true, fullName: true } },
        guardian: { select: { id: true, fullName: true } },
        verifications: true,
      },
    });

    res.json({ success: true, block: block || null });
  } catch (err) {
    next(err);
  }
}

/** POST /api/study-blocks/webhook/distraction-event - Android client reports app usage */
async function distractionEventWebhook(req, res, next) {
  try {
    const { blockId, studentId, appPackage, appName, eventType, durationSec } = req.body;

    if (!blockId || !studentId || !appPackage || !eventType) {
      throw new AppError('blockId, studentId, appPackage, eventType required', 400);
    }

    const block = await prisma.studyBlock.findUnique({ where: { id: blockId } });
    if (!block) throw new AppError('Block not found', 404);
    if (block.studentId !== studentId) throw new AppError('Block does not belong to student', 400);

    const event = await prisma.distractionEvent.create({
      data: {
        blockId,
        studentId,
        appPackage,
        appName,
        eventType,
        durationSec: durationSec || 0,
      },
    });

    // If it's a block-triggered event, mark block as locked
    if (eventType === 'BLOCK_TRIGGERED') {
      await prisma.studyBlock.update({
        where: { id: blockId },
        data: { status: 'LOCKED', isBlocked: true },
      });
    }

    // Notify guardian via websocket/redis
    await publishRedis('disanalyzer:events', JSON.stringify({ action: 'distraction', blockId, event }));

    res.json({ success: true, event });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  reportPageHidden,
  getScreenShareIceServers,
  listBlocks,
  getBlock,
  createBlock,
  updateBlock,
  cancelBlock,
  getActiveBlock,
  distractionEventWebhook,
};
