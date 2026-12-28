const { prisma, publishRedis } = require('../config/db');
const { AppError } = require('../middleware/error');

/** GET /api/guardian/students - list linked students for guardian */
async function listStudents(req, res, next) {
  try {
    const links = await prisma.guardianLink.findMany({
      where: { guardianId: req.user.id, status: 'VERIFIED' },
      include: {
        student: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            deviceToken: true,
            isVerified: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Attach current active block for each student
    const now = new Date();
    const students = await Promise.all(
      links.map(async (link) => {
        const activeBlock = await prisma.studyBlock.findFirst({
          where: {
            studentId: link.studentId,
            status: { in: ['ACTIVE', 'WARNING', 'LOCKED'] },
            startTime: { lte: now },
            endTime: { gt: now },
          },
        });
        return {
          linkId: link.id,
          student: link.student,
          inviteCode: link.inviteCode,
          linkedVia: link.linkedVia,
          verifiedAt: link.verifiedAt,
          activeBlock: activeBlock || null,
        };
      })
    );

    res.json({ success: true, students });
  } catch (err) {
    next(err);
  }
}

/** POST /api/guardian/invites/accept - redeem a student's invite code */
async function acceptInvite(req, res, next) {
  try {
    const rawCode = req.body.inviteCode;
    if (typeof rawCode !== 'string') {
      throw new AppError('Invite code is required', 400);
    }

    const inviteCode = rawCode.trim().replace(/[\s-]/g, '').toUpperCase();
    if (!/^[A-F0-9]{24}$/.test(inviteCode)) {
      throw new AppError('Enter the 24-character invite code from the student', 400);
    }

    const invite = await prisma.guardianLink.findUnique({ where: { inviteCode } });
    if (!invite || invite.status !== 'PENDING' || invite.guardianId) {
      throw new AppError('Invite code is invalid or has already been used', 404);
    }

    const now = new Date();
    if (!invite.expiresAt || invite.expiresAt <= now) {
      throw new AppError('Invite code expired. Ask the student to generate another.', 410);
    }

    const student = await prisma.user.findUnique({
      where: { id: invite.studentId },
      select: { id: true, fullName: true, email: true, phone: true, role: true },
    });
    if (!student || student.role !== 'STUDENT') {
      throw new AppError('Student account for this invite was not found', 404);
    }

    const existingLink = await prisma.guardianLink.findFirst({
      where: {
        studentId: student.id,
        guardianId: req.user.id,
        status: 'VERIFIED',
      },
    });
    if (existingLink) {
      throw new AppError('This student is already linked to your account', 409);
    }

    let result;
    try {
      result = await prisma.guardianLink.updateMany({
        where: {
          id: invite.id,
          guardianId: null,
          status: 'PENDING',
          expiresAt: { gt: now },
        },
        data: {
          guardianId: req.user.id,
          status: 'VERIFIED',
          linkedVia: 'invite_code',
          verifiedAt: now,
          expiresAt: null,
        },
      });
    } catch (err) {
      if (err.code === 'P2002') {
        throw new AppError('This student is already linked to your account', 409);
      }
      throw err;
    }

    if (result.count !== 1) {
      throw new AppError('Invite code expired or has already been used', 409);
    }

    res.json({ success: true, student });
  } catch (err) {
    next(err);
  }
}

/** GET /api/guardian/students/:studentId/blocks - blocks for a linked student */
async function getStudentBlocks(req, res, next) {
  try {
    const { studentId } = req.params;

    const link = await prisma.guardianLink.findFirst({
      where: { guardianId: req.user.id, studentId, status: 'VERIFIED' },
    });
    if (!link) {
      throw new AppError('Not linked to this student', 403);
    }

    const blocks = await prisma.studyBlock.findMany({
      where: { studentId },
      orderBy: { startTime: 'desc' },
      include: {
        distractionEvents: { orderBy: { createdAt: 'desc' }, take: 20 },
        alerts: { orderBy: { createdAt: 'desc' } },
      },
    });

    res.json({ success: true, blocks });
  } catch (err) {
    next(err);
  }
}

/** GET /api/guardian/alerts - guardian's alert inbox */
async function listAlerts(req, res, next) {
  try {
    const { status, limit = '50' } = req.query;

    const where = { guardianId: req.user.id };
    if (status) where.status = status;

    const alerts = await prisma.alert.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: parseInt(limit),
      include: {
        student: { select: { id: true, fullName: true } },
        block: {
          select: { id: true, mode: true, status: true, startTime: true, endTime: true },
        },
      },
    });

    res.json({ success: true, alerts, count: alerts.length });
  } catch (err) {
    next(err);
  }
}

/** POST /api/guardian/alerts/:id/respond - guardian responds to an alert */
async function respondToAlert(req, res, next) {
  try {
    const { id } = req.params;
    const { guardianAction } = req.body;

    const alert = await prisma.alert.findUnique({ where: { id }, include: { block: true } });
    if (!alert) throw new AppError('Alert not found', 404);
    if (alert.guardianId !== req.user.id) throw new AppError('Not authorized', 403);
    if (alert.status === 'ACTIONED') throw new AppError('This alert has already been actioned', 409);

    const cancellationRequest = alert.kind === 'CANCELLATION_REQUEST';
    const allowedActions = cancellationRequest
      ? ['APPROVE_CANCEL', 'REJECT_CANCEL']
      : ['DISMISS', 'CONFIRM_BLOCK', 'OVERRIDE_RELEASE'];
    if (!guardianAction || !allowedActions.includes(guardianAction)) {
      throw new AppError('Valid guardianAction required', 400);
    }

    if (
      cancellationRequest &&
      guardianAction === 'APPROVE_CANCEL' &&
      alert.block.status !== 'SCHEDULED'
    ) {
      throw new AppError('This focus window is no longer scheduled', 409);
    }

    const updateData = {
      status: 'ACTIONED',
      guardianAction,
      respondedAt: new Date(),
    };

    const updatedAlert = await prisma.$transaction(async (transaction) => {
      const updated = await transaction.alert.update({ where: { id }, data: updateData });

      if (
        (guardianAction === 'APPROVE_CANCEL' || guardianAction === 'OVERRIDE_RELEASE') &&
        alert.block
      ) {
        await transaction.studyBlock.update({
          where: { id: alert.blockId },
          data: { status: 'COMPLETED', isBlocked: false, autoReleasedAt: new Date() },
        });
      } else if (guardianAction === 'CONFIRM_BLOCK' && alert.block) {
        await transaction.studyBlock.update({
          where: { id: alert.blockId },
          data: { status: 'LOCKED', isBlocked: true },
        });
      }

      return updated;
    });

    await publishRedis('disanalyzer:alerts', JSON.stringify({
      action: cancellationRequest ? 'cancellation_response' : 'guardian_response',
      alertId: id,
      blockId: alert.blockId,
      studentId: alert.studentId,
      guardianAction,
    }));

    res.json({ success: true, alert: updatedAlert });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listStudents,
  acceptInvite,
  getStudentBlocks,
  listAlerts,
  respondToAlert,
};
