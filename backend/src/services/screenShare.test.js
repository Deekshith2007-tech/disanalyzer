const { createHmac } = require('crypto');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createIceServers } = require('./screenShare');

const environmentKeys = [
  'TURN_URLS',
  'TURN_SHARED_SECRET',
  'TURN_CREDENTIAL_TTL_SECONDS',
];

function withEnvironment(values, callback) {
  const original = Object.fromEntries(
    environmentKeys.map((key) => [key, process.env[key]])
  );

  try {
    for (const key of environmentKeys) {
      if (values[key] === undefined) delete process.env[key];
      else process.env[key] = values[key];
    }
    callback();
  } finally {
    for (const key of environmentKeys) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
  }
}

test('screen sharing reports a configuration error when TURN is missing', () => {
  withEnvironment({}, () => {
    assert.throws(
      () => createIceServers('student-id'),
      (error) => error.statusCode === 503
    );
  });
});

test('screen sharing generates short-lived coturn REST credentials', () => {
  withEnvironment({
    TURN_URLS: 'turn:turn.example.test:3478?transport=udp,turns:turn.example.test:5349?transport=tcp',
    TURN_SHARED_SECRET: 'test-shared-secret',
    TURN_CREDENTIAL_TTL_SECONDS: '3600',
  }, () => {
    const [server] = createIceServers('student-id');
    const [expiresAt, userId] = server.username.split(':');

    assert.deepEqual(server.urls, [
      'turn:turn.example.test:3478?transport=udp',
      'turns:turn.example.test:5349?transport=tcp',
    ]);
    assert.equal(userId, 'student-id');
    assert.ok(Number(expiresAt) > Math.floor(Date.now() / 1000));
    assert.equal(
      server.credential,
      createHmac('sha1', 'test-shared-secret').update(server.username).digest('base64')
    );
  });
});
