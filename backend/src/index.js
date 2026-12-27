const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
require('dotenv').config();

const { PrismaClient } = require('@prisma/client');
const authRoutes = require('./routes/auth');
const blockRoutes = require('./routes/blocks');
const guardianRoutes = require('./routes/guardian');
const verificationRoutes = require('./routes/verifications');
const alertRoutes = require('./routes/alerts');
const { errorHandler } = require('./middleware/error');
const { startScheduler, stopScheduler } = require('./services/scheduler');
const { initWebSocket, broadcastToUser } = require('./services/ws');
const { redis } = require('./config/db');

const app = express();
const PORT = process.env.PORT || 5000;

// Global prisma instance
global.prisma = new PrismaClient();

// Middleware
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_URL || '*', credentials: true }));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'disanalyzer-backend', timestamp: new Date().toISOString() });
});

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/study-blocks', blockRoutes);
app.use('/api/guardian', guardianRoutes);
app.use('/api/verifications', verificationRoutes);
app.use('/api/alerts', alertRoutes);

// 404
app.use((req, res) => {
  res.status(404).json({ success: false, message: 'Route not found' });
});

// Error handler
app.use(errorHandler);

const server = app.listen(PORT, () => {
  console.log(`Disanalyzer backend running on port ${PORT}`);
  console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
});

// Start background scheduler (state machine + auto-release)
startScheduler();

// WebSocket for real-time updates
const wss = initWebSocket(server);

// Bridge Redis pub/sub -> WebSocket broadcasts
;(async () => {
  try {
    await redis.connect();
    const pubSub = redis.duplicate();
    await pubSub.connect();
    await pubSub.subscribe('disanalyzer:blocks', (message) => {
      try {
        const data = JSON.parse(message);
        if (data.studentId) broadcastToUser(data.studentId, { type: 'block_update', ...data });
        if (data.guardianId) broadcastToUser(data.guardianId, { type: 'block_update', ...data });
      } catch (e) {}
    });
    await pubSub.subscribe('disanalyzer:events', (message) => {
      try {
        const data = JSON.parse(message);
        if (data.blockId) {
          // fetch block to get studentId
          broadcastToUser('global', { type: 'distraction_event', ...data });
        }
      } catch (e) {}
    });
    await pubSub.subscribe('disanalyzer:alerts', (message) => {
      try {
        const data = JSON.parse(message);
        broadcastToUser('global', { type: 'guardian_response', ...data });
      } catch (e) {}
    });
    console.log('[Redis] subscribed to disanalyzer channels');
  } catch (err) {
    console.warn('[Redis] pub/sub bridge not available:', err.message || err.code || err.name);
  }
})();

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('SIGTERM received, shutting down...');
  stopScheduler();
  await global.prisma.$disconnect();
  server.close();
});

process.on('SIGINT', async () => {
  console.log('SIGINT received, shutting down...');
  stopScheduler();
  await global.prisma.$disconnect();
  server.close();
});

module.exports = app;
