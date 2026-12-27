const { PrismaClient } = require('@prisma/client');
const { hashPassword } = require('../src/utils/password');

const prisma = new PrismaClient();

async function main() {
  // Create a demo student
  const studentPasswordHash = await hashPassword('student123');
  const student = await prisma.user.upsert({
    where: { email: 'student@example.com' },
    update: {},
    create: {
      email: 'student@example.com',
      fullName: 'Demo Student',
      passwordHash: studentPasswordHash,
      role: 'STUDENT',
      isVerified: true,
    },
  });

  // Create a demo guardian
  const guardianPasswordHash = await hashPassword('guardian123');
  const guardian = await prisma.user.upsert({
    where: { email: 'guardian@example.com' },
    update: {},
    create: {
      email: 'guardian@example.com',
      fullName: 'Demo Guardian',
      passwordHash: guardianPasswordHash,
      role: 'GUARDIAN',
      isVerified: true,
    },
  });

  // Link guardian to student
  const inviteCode = 'STUDY-2026';
  await prisma.guardianLink.upsert({
    where: { inviteCode },
    update: {},
    create: {
      studentId: student.id,
      guardianId: guardian.id,
      inviteCode,
      status: 'VERIFIED',
      linkedVia: 'email',
      verifiedAt: new Date(),
    },
  });

  console.log('Seed complete:');
  console.log('  Student:', student.email, '(password: student123)');
  console.log('  Guardian:', guardian.email, '(password: guardian123)');
  console.log('  Invite code:', inviteCode);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
