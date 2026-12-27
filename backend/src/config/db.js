const { PrismaClient } = require('@prisma/client');
const { createClient } = require('redis');

const prisma = new PrismaClient();
let redisUnavailableLogged = false;

const redisClient = createClient({
  url: process.env.REDIS_URL || 'redis://localhost:6379',
  socket: {
    reconnectStrategy: (retries) => Math.min(Math.max(retries, 1) * 1000, 30000),
  },
});

redisClient.on('error', (err) => {
  if (redisUnavailableLogged) return;
  redisUnavailableLogged = true;
  console.error('[Redis] Client Error:', err.message || err.code || err.name);
});

redisClient.on('ready', () => {
  redisUnavailableLogged = false;
  console.log('Redis connected');
});

const connectRedis = async () => {
  try {
    await redisClient.connect();
  } catch (err) {
    console.warn('Redis not available, continuing without cache:', err.message);
  }
};

async function publishRedis(channel, message) {
  if (!redisClient.isReady) return;

  try {
    await redisClient.publish(channel, message);
  } catch (err) {
    console.warn(`[Redis] Failed to publish to ${channel}:`, err.message);
  }
}

module.exports = { prisma, redis: redisClient, connectRedis, publishRedis };
