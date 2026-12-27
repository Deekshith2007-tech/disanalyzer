const assert = require('node:assert/strict');
const { test } = require('node:test');
const nodemailer = require('nodemailer');

test('page-exit email sends the requested message to the guardian', async () => {
  const originalCreateTransport = nodemailer.createTransport;
  const originalEnvironment = {
    SENDGRID_API_KEY: process.env.SENDGRID_API_KEY,
    SENDGRID_FROM_EMAIL: process.env.SENDGRID_FROM_EMAIL,
    SENDGRID_FROM_NAME: process.env.SENDGRID_FROM_NAME,
  };
  let sentMessage;

  process.env.SENDGRID_API_KEY = 'test-api-key';
  process.env.SENDGRID_FROM_EMAIL = 'sender@example.test';
  process.env.SENDGRID_FROM_NAME = 'Disanalyzer';
  nodemailer.createTransport = () => ({
    sendMail: async (message) => {
      sentMessage = message;
      return { messageId: 'test-message' };
    },
  });

  const servicePath = require.resolve('./sms');
  delete require.cache[servicePath];
  try {
    const { sendGuardianPageExitEmail } = require('./sms');
    const result = await sendGuardianPageExitEmail({
      email: 'parent@example.test',
      emailNotificationsEnabled: true,
    });

    assert.equal(result.success, true);
    assert.equal(sentMessage.to, 'parent@example.test');
    assert.equal(sentMessage.subject, 'this mail was distracted');
    assert.match(sentMessage.html, /this mail was distracted/);
  } finally {
    delete require.cache[servicePath];
    nodemailer.createTransport = originalCreateTransport;
    for (const [key, value] of Object.entries(originalEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('page-exit email reports when guardian email notifications are disabled', async () => {
  const { sendGuardianPageExitEmail } = require('./sms');
  const result = await sendGuardianPageExitEmail({
    email: 'parent@example.test',
    emailNotificationsEnabled: false,
  });

  assert.deepEqual(result, {
    success: false,
    reason: 'email_notifications_disabled',
  });
});
