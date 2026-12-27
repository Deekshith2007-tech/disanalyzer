const { createHmac } = require('crypto');
const { AppError } = require('../middleware/error');

function createIceServers(userId) {
  const urls = (process.env.TURN_URLS || '')
    .split(',')
    .map((url) => url.trim())
    .filter(Boolean);
  const secret = process.env.TURN_SHARED_SECRET;

  if (!urls.length || !secret) {
    throw new AppError('Live screen sharing is not configured. Contact the administrator.', 503);
  }

  const configuredTtl = Number.parseInt(process.env.TURN_CREDENTIAL_TTL_SECONDS || '14400', 10);
  const ttlSeconds = Number.isInteger(configuredTtl) && configuredTtl > 0
    ? configuredTtl
    : 14400;
  const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
  const username = `${expiresAt}:${userId}`;
  const credential = createHmac('sha1', secret).update(username).digest('base64');

  return [{
    urls,
    username,
    credential,
  }];
}

module.exports = { createIceServers };
