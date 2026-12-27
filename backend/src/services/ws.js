const { WebSocketServer } = require('ws');
const { prisma } = require('../config/db');
const { verifyAccessToken } = require('../middleware/auth');

let wss = null;
const clients = new Map();
const pendingShares = new Map();
const pendingShareTimeouts = new Map();
const activeShares = new Map();
const PENDING_SHARE_TIMEOUT_MS = 5 * 60 * 1000;

function send(ws, payload) {
  if (ws.readyState === 1) ws.send(JSON.stringify(payload));
}

function sendToUser(userId, payload) {
  const userConnections = clients.get(userId);
  if (!userConnections) return;
  for (const ws of userConnections) send(ws, payload);
}

async function getActiveBlock(blockId) {
  const block = await prisma.studyBlock.findUnique({
    where: { id: blockId },
    select: {
      id: true,
      studentId: true,
      guardianId: true,
      status: true,
      startTime: true,
      endTime: true,
    },
  });
  const now = new Date();

  if (
    !block ||
    !block.guardianId ||
    !['ACTIVE', 'WARNING', 'LOCKED'].includes(block.status) ||
    block.startTime > now ||
    block.endTime <= now
  ) {
    return null;
  }

  return block;
}

async function verifyShareParticipant(user, block, requireVerifiedLink = true) {
  const isStudent = user.role === 'STUDENT' && block.studentId === user.id;
  const isGuardian = user.role === 'GUARDIAN' && block.guardianId === user.id;
  if (!isStudent && !isGuardian) return false;
  if (!requireVerifiedLink) return true;

  const link = await prisma.guardianLink.findFirst({
    where: {
      studentId: block.studentId,
      guardianId: user.id,
      status: 'VERIFIED',
    },
  });
  return Boolean(link);
}

async function handleShareMessage(ws, message) {
  if (!message || typeof message !== 'object' || typeof message.blockId !== 'string') {
    send(ws, { type: 'share:error', message: 'Invalid screen-sharing message' });
    return;
  }

  const block = message.type === 'share:end'
    ? await prisma.studyBlock.findUnique({
      where: { id: message.blockId },
      select: { id: true, studentId: true, guardianId: true },
    })
    : await getActiveBlock(message.blockId);
  if (
    !block ||
    !(await verifyShareParticipant(ws.user, block, message.type !== 'share:end'))
  ) {
    send(ws, { type: 'share:error', blockId: message.blockId, message: 'Screen sharing is not authorized for this focus window' });
    return;
  }

  const isStudent = ws.user.id === block.studentId;
  const otherUserId = isStudent ? block.guardianId : block.studentId;

  if (message.type === 'share:offer') {
    if (!isStudent || !message.sdp || message.sdp.type !== 'offer' || typeof message.sdp.sdp !== 'string') {
      send(ws, { type: 'share:error', blockId: block.id, message: 'Invalid screen-sharing offer' });
      return;
    }

    const offer = {
      type: 'share:offer',
      blockId: block.id,
      studentId: block.studentId,
      studentName: ws.user.fullName,
      sdp: message.sdp,
    };
    const previousTimeout = pendingShareTimeouts.get(block.id);
    if (previousTimeout) clearTimeout(previousTimeout);
    pendingShares.set(block.id, {
      studentId: block.studentId,
      guardianId: block.guardianId,
      offer,
    });
    const timeout = setTimeout(() => {
      const pending = pendingShares.get(block.id);
      if (!pending) return;
      pendingShares.delete(block.id);
      pendingShareTimeouts.delete(block.id);
      sendToUser(pending.studentId, { type: 'share:end', blockId: block.id });
      sendToUser(pending.guardianId, { type: 'share:end', blockId: block.id });
    }, PENDING_SHARE_TIMEOUT_MS);
    timeout.unref();
    pendingShareTimeouts.set(block.id, timeout);
    sendToUser(block.guardianId, offer);
    return;
  }

  if (message.type === 'share:answer') {
    const pending = pendingShares.get(block.id);
    if (
      isStudent ||
      !pending ||
      pending.guardianId !== ws.user.id ||
      !message.sdp ||
      message.sdp.type !== 'answer' ||
      typeof message.sdp.sdp !== 'string'
    ) {
      send(ws, { type: 'share:error', blockId: block.id, message: 'No matching screen-sharing request was found' });
      return;
    }

    pendingShares.delete(block.id);
    const pendingTimeout = pendingShareTimeouts.get(block.id);
    if (pendingTimeout) clearTimeout(pendingTimeout);
    pendingShareTimeouts.delete(block.id);
    activeShares.set(block.id, {
      studentId: block.studentId,
      guardianId: block.guardianId,
    });
    sendToUser(otherUserId, {
      type: 'share:answer',
      blockId: block.id,
      sdp: message.sdp,
    });
    return;
  }

  if (message.type === 'share:end') {
    pendingShares.delete(block.id);
    const pendingTimeout = pendingShareTimeouts.get(block.id);
    if (pendingTimeout) clearTimeout(pendingTimeout);
    pendingShareTimeouts.delete(block.id);
    activeShares.delete(block.id);
    const ended = { type: 'share:end', blockId: block.id };
    sendToUser(block.studentId, ended);
    sendToUser(block.guardianId, ended);
    return;
  }

  send(ws, { type: 'share:error', blockId: block.id, message: 'Unsupported screen-sharing message' });
}

function closeSharesForUser(userId) {
  for (const [blockId, share] of pendingShares) {
    if (share.studentId !== userId && share.guardianId !== userId) continue;
    pendingShares.delete(blockId);
    const timeout = pendingShareTimeouts.get(blockId);
    if (timeout) clearTimeout(timeout);
    pendingShareTimeouts.delete(blockId);
    const otherUserId = share.studentId === userId ? share.guardianId : share.studentId;
    sendToUser(otherUserId, { type: 'share:end', blockId });
  }

  for (const [blockId, share] of activeShares) {
    if (share.studentId !== userId && share.guardianId !== userId) continue;
    activeShares.delete(blockId);
    const otherUserId = share.studentId === userId ? share.guardianId : share.studentId;
    sendToUser(otherUserId, { type: 'share:end', blockId });
  }
}

function initWebSocket(server) {
  wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 1024 * 1024,
    handleProtocols: (protocols) => protocols.has('disanalyzer') ? 'disanalyzer' : false,
    verifyClient: (info, done) => {
      const offeredProtocols = (info.req.headers['sec-websocket-protocol'] || '')
        .split(',')
        .map((protocol) => protocol.trim());
      const authProtocol = offeredProtocols.find((protocol) => protocol.startsWith('auth.'));
      const token = authProtocol?.slice('auth.'.length);

      if (!offeredProtocols.includes('disanalyzer') || !token) {
        done(false, 401, 'Authentication required');
        return;
      }

      try {
        const decoded = verifyAccessToken(token);
        prisma.user.findUnique({
          where: { id: decoded.userId },
          select: { id: true, fullName: true, role: true },
        }).then((user) => {
          if (!user) {
            done(false, 401, 'Authentication required');
            return;
          }
          info.req.disanalyzerUser = user;
          done(true);
        }).catch((error) => {
          console.error('[WebSocket] Authentication lookup failed:', error.message);
          done(false, 503, 'Authentication unavailable');
        });
      } catch {
        done(false, 401, 'Authentication required');
      }
    },
  });

  wss.on('connection', (ws, req) => {
    const user = req.disanalyzerUser;
    ws.user = user;

    if (!clients.has(user.id)) clients.set(user.id, new Set());
    clients.get(user.id).add(ws);

    ws.on('message', (data, isBinary) => {
      if (isBinary) {
        send(ws, { type: 'share:error', message: 'Binary WebSocket messages are not supported' });
        return;
      }

      let message;
      try {
        message = JSON.parse(data.toString());
      } catch {
        send(ws, { type: 'share:error', message: 'Invalid WebSocket message' });
        return;
      }

      handleShareMessage(ws, message).catch((error) => {
        console.error('[WebSocket] Screen-sharing message failed:', error.message);
        send(ws, {
          type: 'share:error',
          blockId: message.blockId,
          message: 'Unable to process screen-sharing request',
        });
      });
    });

    ws.on('close', () => {
      const userConnections = clients.get(user.id);
      if (!userConnections) return;
      userConnections.delete(ws);
      if (userConnections.size === 0) {
        clients.delete(user.id);
        closeSharesForUser(user.id);
      }
    });

    ws.on('error', (error) => {
      console.error('[WebSocket] Connection error:', error.message);
    });
    send(ws, { type: 'connected', userId: user.id });

    for (const share of pendingShares.values()) {
      if (share.guardianId === user.id) send(ws, share.offer);
    }
  });

  console.log('[WebSocket] initialized on authenticated /ws');
  return wss;
}

function broadcastToUser(userId, payload) {
  sendToUser(userId, payload);
}

function broadcastToUsers(userIds, payload) {
  for (const userId of userIds) broadcastToUser(userId, payload);
}

function getWSS() {
  return wss;
}

function endShareForBlock(blockId) {
  const pending = pendingShares.get(blockId);
  const active = activeShares.get(blockId);
  const share = pending || active;
  if (!share) return;

  pendingShares.delete(blockId);
  const timeout = pendingShareTimeouts.get(blockId);
  if (timeout) clearTimeout(timeout);
  pendingShareTimeouts.delete(blockId);
  activeShares.delete(blockId);
  sendToUser(share.studentId, { type: 'share:end', blockId });
  sendToUser(share.guardianId, { type: 'share:end', blockId });
}

module.exports = {
  initWebSocket,
  broadcastToUser,
  broadcastToUsers,
  endShareForBlock,
  getWSS,
};
