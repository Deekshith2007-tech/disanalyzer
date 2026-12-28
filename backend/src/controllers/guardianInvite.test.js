const assert = require('node:assert/strict');
const { test } = require('node:test');
const { prisma } = require('../config/db');
const { createGuardianInvite } = require('./authController');
const { acceptInvite } = require('./guardianController');

function createResponse() {
  return {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

function stubMethod(t, target, methodName, implementation) {
  const original = target[methodName];
  target[methodName] = implementation;
  t.after(() => {
    target[methodName] = original;
  });
}

test('student invite creation returns a high-entropy code that expires in 24 hours', async (t) => {
  let createInput;
  stubMethod(t, prisma.guardianLink, 'findFirst', async () => null);
  stubMethod(t, prisma.guardianLink, 'create', async (input) => {
    createInput = input;
    return input.data;
  });
  const response = createResponse();
  let error;

  await createGuardianInvite({ user: { id: 'student-id' } }, response, (err) => {
    error = err;
  });

  assert.ifError(error);
  assert.equal(response.statusCode, 201);
  assert.match(response.body.inviteCode, /^[A-F0-9]{24}$/);
  assert.equal(response.body.expiresAt.getTime() - Date.now() <= 24 * 60 * 60 * 1000, true);
  assert.equal(createInput.data.studentId, 'student-id');
  assert.equal(createInput.data.guardianId, undefined);
});

test('guardian acceptance verifies the invite and associates the authenticated guardian', async (t) => {
  const now = new Date();
  const invite = {
    id: 'invite-id',
    studentId: 'student-id',
    guardianId: null,
    status: 'PENDING',
    expiresAt: new Date(now.getTime() + 60_000),
  };
  const student = {
    id: invite.studentId,
    fullName: 'Test Student',
    role: 'STUDENT',
  };
  let updateInput;
  stubMethod(t, prisma.guardianLink, 'findUnique', async () => invite);
  stubMethod(t, prisma.guardianLink, 'findFirst', async () => null);
  stubMethod(t, prisma.user, 'findUnique', async () => student);
  stubMethod(t, prisma.guardianLink, 'updateMany', async (input) => {
    updateInput = input;
    return { count: 1 };
  });
  const response = createResponse();
  let error;

  await acceptInvite(
    { body: { inviteCode: ' aabb-ccdd-eeff-0011-2233-4455 ' }, user: { id: 'guardian-id' } },
    response,
    (err) => {
      error = err;
    }
  );

  assert.ifError(error);
  assert.equal(response.body.student.fullName, 'Test Student');
  assert.equal(updateInput.data.guardianId, 'guardian-id');
  assert.equal(updateInput.data.status, 'VERIFIED');
});

test('expired guardian invites are rejected without linking the account', async (t) => {
  let updateCalled = false;
  stubMethod(t, prisma.guardianLink, 'findUnique', async () => ({
    id: 'invite-id',
    studentId: 'student-id',
    guardianId: null,
    status: 'PENDING',
    expiresAt: new Date(Date.now() - 60_000),
  }));
  stubMethod(t, prisma.guardianLink, 'updateMany', async () => {
    updateCalled = true;
    return { count: 1 };
  });
  let error;

  await acceptInvite(
    { body: { inviteCode: 'AABBCCDDEEFF001122334455' }, user: { id: 'guardian-id' } },
    createResponse(),
    (err) => {
      error = err;
    }
  );

  assert.equal(error.statusCode, 410);
  assert.equal(updateCalled, false);
});
