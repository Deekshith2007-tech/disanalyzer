/**
 * Study Block Scheduler
 *
 * Runs every 30 seconds and manages the study block state machine:
 *   SCHEDULED -> ACTIVE (when startTime reached)
 *   ACTIVE/WARNING -> COMPLETED (when endTime reached -> auto release)
 *
 * Also publishes state changes to Redis so the Android client and
 * WebSocket subscribers get real-time updates.
 */

const { prisma, publishRedis } = require('../config/db');
const { sendGuardianBlockStartEmail } = require('./sms');
const { endShareForBlock } = require('./ws');

let intervalId = null;
let running = false;

const TICK_MS = 30 * 1000; // every 30 seconds

async function tick() {
  if (running) return;
  running = true;

  try {
    const now = new Date();

    // 1. Activate scheduled blocks whose startTime has arrived
    const toActivate = await prisma.studyBlock.findMany({
      where: {
        status: 'SCHEDULED',
        startTime: { lte: now },
      },
      include: {
        student: { select: { fullName: true } },
        guardian: {
          select: { fullName: true, email: true, emailNotificationsEnabled: true },
        },
      },
    });

    for (const block of toActivate) {
      await prisma.studyBlock.update({
        where: { id: block.id },
        data: { status: 'ACTIVE', distractionMinutes: 0, isBlocked: false },
      });

      await publish('block:activated', {
        blockId: block.id,
        studentId: block.studentId,
        guardianId: block.guardianId,
        status: 'ACTIVE',
        mode: block.mode,
        startTime: block.startTime,
        endTime: block.endTime,
      });

      if (block.guardian) {
        const emailResult = await sendGuardianBlockStartEmail(
          block.guardian,
          block.student,
          block
        );
        if (!emailResult.success) {
          console.warn(
            `[Scheduler] Guardian start email not sent for block ${block.id}: ${emailResult.reason}`
          );
        }
      }

      console.log(`[Scheduler] Block ${block.id} activated for student ${block.studentId}`);
    }

    // 2. Complete blocks whose endTime has passed (auto-release)
    const toComplete = await prisma.studyBlock.findMany({
      where: {
        status: { in: ['ACTIVE', 'WARNING', 'LOCKED'] },
        endTime: { lt: now },
      },
    });

    for (const block of toComplete) {
      await prisma.studyBlock.update({
        where: { id: block.id },
        data: {
          status: 'COMPLETED',
          isBlocked: false,
          autoReleasedAt: now,
        },
      });
      endShareForBlock(block.id);

      await publish('block:completed', {
        blockId: block.id,
        studentId: block.studentId,
        status: 'COMPLETED',
        autoReleasedAt: now,
      });

      console.log(`[Scheduler] Block ${block.id} completed (auto-release) for student ${block.studentId}`);
    }

    // 3. Optionally: escalate ACTIVE -> WARNING based on distraction counter
    // This is mostly driven by the Android client, but we can reconcile here.
    const warningBlocks = await prisma.studyBlock.findMany({
      where: {
        status: 'ACTIVE',
      },
      include: {
        _count: { select: { distractionEvents: true } },
      },
    });

    for (const block of warningBlocks) {
      // If distraction events exceed grace, move to WARNING
      const recentEvents = await prisma.distractionEvent.count({
        where: {
          blockId: block.id,
          eventType: { in: ['OPENED', 'SWITCHED_AWAY'] },
          createdAt: { gte: block.startTime },
        },
      });

      if (recentEvents > 0 && block.graceLimitMinutes > 0) {
        // Simple heuristic: any distraction event starts the warning path;
        // the Android client drives finer thresholds.
        await prisma.studyBlock.update({
          where: { id: block.id },
          data: { status: 'WARNING' },
        });

        await publish('block:warning', {
          blockId: block.id,
          studentId: block.studentId,
          status: 'WARNING',
        });
      }
    }
  } catch (err) {
    console.error('[Scheduler] tick error:', err.message);
  } finally {
    running = false;
  }
}

function publish(channel, payload) {
  return publishRedis(channel, JSON.stringify(payload));
}

function startScheduler() {
  if (intervalId) return;
  tick(); // run immediately on start
  intervalId = setInterval(tick, TICK_MS);
  console.log('[Scheduler] started');
}

function stopScheduler() {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
  console.log('[Scheduler] stopped');
}

module.exports = { startScheduler, stopScheduler };
