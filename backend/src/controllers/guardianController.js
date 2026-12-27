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
  getStudentBlocks,
  listAlerts,
  respondToAlert,
};
