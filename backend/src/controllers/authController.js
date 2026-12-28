const { prisma } = require('../config/db');
const { hashPassword, comparePassword } = require('../utils/password');
const crypto = require('crypto');
const {
  generateTokens,
  verifyRefreshToken,
} = require('../middleware/auth');
const { AppError } = require('../middleware/error');
const { redis } = require('../config/db');

/** POST /api/auth/register */
async function register(req, res, next) {
  try {
    const { email, phone, password, fullName, role } = req.body;

    if (!password || password.length < 6) {
      throw new AppError('Password must be at least 6 characters', 400);
    }
    if (!fullName) {
      throw new AppError('Full name is required', 400);
    }
    if (!role || !['STUDENT', 'GUARDIAN'].includes(role)) {
      throw new AppError('Role must be STUDENT or GUARDIAN', 400);
    }
    if (!email && !phone) {
      throw new AppError('Email or phone is required', 400);
    }

    // Check existing user
    const existing = await prisma.user.findFirst({
      where: {
        OR: [
          ...(email ? [{ email }] : []),
          ...(phone ? [{ phone }] : []),
        ],
      },
    });
    if (existing) {
      throw new AppError('User already exists with this email or phone', 409);
    }

    const passwordHash = await hashPassword(password);

    const user = await prisma.user.create({
      data: {
        email: email || null,
        phone: phone || null,
        passwordHash,
        fullName,
        role,
        isVerified: !!phone, // phone users considered verified via OTP later
      },
      select: {
        id: true,
        email: true,
        phone: true,
        fullName: true,
        role: true,
        isVerified: true,
        emailNotificationsEnabled: true,
        createdAt: true,
      },
    });

    res.status(201).json({
      success: true,
      message: 'User registered successfully',
      user,
    });
  } catch (err) {
    next(err);
  }
}

/** POST /api/auth/login */
async function login(req, res, next) {
  try {
    const { email, phone, password } = req.body;

    if (!email && !phone) {
      throw new AppError('Email or phone is required', 400);
    }
    if (!password) {
      throw new AppError('Password is required', 400);
    }

    const user = await prisma.user.findFirst({
      where: {
        OR: [
          ...(email ? [{ email }] : []),
          ...(phone ? [{ phone }] : []),
        ],
      },
    });

    if (!user) {
      throw new AppError('Invalid credentials', 401);
    }

    const isMatch = await comparePassword(password, user.passwordHash);
    if (!isMatch) {
      throw new AppError('Invalid credentials', 401);
    }

    const { accessToken, refreshToken } = generateTokens(user);

    res.json({
      success: true,
      message: 'Login successful',
      tokens: { accessToken, refreshToken },
      user: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        fullName: user.fullName,
        role: user.role,
        isVerified: user.isVerified,
        emailNotificationsEnabled: user.emailNotificationsEnabled,
        deviceToken: user.deviceToken,
      },
    });
  } catch (err) {
    next(err);
  }
}

/** POST /api/auth/refresh */
async function refresh(req, res, next) {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) {
      throw new AppError('Refresh token is required', 400);
    }

    const decoded = verifyRefreshToken(refreshToken);
    const user = await prisma.user.findUnique({ where: { id: decoded.userId } });
    if (!user) {
      throw new AppError('User not found', 401);
    }

    const { accessToken, refreshToken: newRefreshToken } = generateTokens(user);

    res.json({
      success: true,
      tokens: { accessToken, refreshToken: newRefreshToken },
    });
  } catch (err) {
    if (err.name === 'TokenExpiredError' || err.name === 'JsonWebTokenError') {
      return res.status(401).json({ success: false, message: 'Invalid or expired refresh token' });
    }
    next(err);
  }
}

/** POST /api/auth/device-token : register FCM token for the logged-in user */
async function registerDeviceToken(req, res, next) {
  try {
    const { deviceToken } = req.body;
    if (!deviceToken) {
      throw new AppError('deviceToken is required', 400);
    }

    await prisma.user.update({
      where: { id: req.user.id },
      data: { deviceToken },
    });

    res.json({ success: true, message: 'Device token registered' });
  } catch (err) {
    next(err);
  }
}

/** POST /api/auth/logout */
async function logout(req, res, next) {
  try {
    // Optionally clear device token
    await prisma.user.update({
      where: { id: req.user.id },
      data: { deviceToken: null },
    });
    res.json({ success: true, message: 'Logged out' });
  } catch (err) {
    next(err);
  }
}

/** GET /api/auth/me */
async function me(req, res, next) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: {
        id: true,
        email: true,
        phone: true,
        fullName: true,
        role: true,
        isVerified: true,
        emailNotificationsEnabled: true,
        deviceToken: true,
        createdAt: true,
      },
    });
    res.json({ success: true, user });
  } catch (err) {
    next(err);
  }
}

/** PATCH /api/auth/password */
async function changePassword(req, res, next) {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      throw new AppError('Current and new passwords are required', 400);
    }
    if (newPassword.length < 6) {
      throw new AppError('New password must be at least 6 characters', 400);
    }

    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!user || !(await comparePassword(currentPassword, user.passwordHash))) {
      throw new AppError('Current password is incorrect', 400);
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await hashPassword(newPassword) },
    });

    res.json({ success: true, message: 'Password updated successfully' });
  } catch (err) {
    next(err);
  }
}

/** PATCH /api/auth/profile */
async function updateProfile(req, res, next) {
  try {
    const { currentPassword, fullName, email, phone } = req.body;
    if (!currentPassword) throw new AppError('Current password is required', 400);

    const existingUser = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!existingUser || !(await comparePassword(currentPassword, existingUser.passwordHash))) {
      throw new AppError('Current password is incorrect', 400);
    }

    const data = {};
    if (fullName !== undefined) {
      if (!fullName.trim()) throw new AppError('Full name cannot be empty', 400);
      data.fullName = fullName.trim();
    }
    if (email !== undefined) data.email = email.trim().toLowerCase() || null;
    if (phone !== undefined) data.phone = phone.trim() || null;

    const nextEmail = data.email !== undefined ? data.email : existingUser.email;
    const nextPhone = data.phone !== undefined ? data.phone : existingUser.phone;
    if (!nextEmail && !nextPhone) {
      throw new AppError('At least one email address or phone number is required', 400);
    }

    const duplicate = await prisma.user.findFirst({
      where: {
        id: { not: existingUser.id },
        OR: [
          ...(nextEmail ? [{ email: nextEmail }] : []),
          ...(nextPhone ? [{ phone: nextPhone }] : []),
        ],
      },
      select: { id: true },
    });
    if (duplicate) throw new AppError('Email or phone is already in use', 409);

    const user = await prisma.user.update({
      where: { id: existingUser.id },
      data,
      select: {
        id: true,
        email: true,
        phone: true,
        fullName: true,
        role: true,
        isVerified: true,
        emailNotificationsEnabled: true,
        createdAt: true,
      },
    });

    res.json({ success: true, user });
  } catch (err) {
    next(err);
  }
}

/** PATCH /api/auth/notification-preferences */
async function updateNotificationPreferences(req, res, next) {
  try {
    const { emailNotificationsEnabled } = req.body;
    if (typeof emailNotificationsEnabled !== 'boolean') {
      throw new AppError('emailNotificationsEnabled must be a boolean', 400);
    }
    if (emailNotificationsEnabled && !req.user.email) {
      throw new AppError('Add an email address before enabling email notifications', 400);
    }

    const user = await prisma.user.update({
      where: { id: req.user.id },
      data: { emailNotificationsEnabled },
      select: { emailNotificationsEnabled: true },
    });

    res.json({ success: true, preferences: user });
  } catch (err) {
    next(err);
  }
}

/** GET /api/auth/linked-guardians */
async function listLinkedGuardians(req, res, next) {
  try {
    const links = await prisma.guardianLink.findMany({
      where: { studentId: req.user.id, status: 'VERIFIED' },
      include: {
        guardian: {
          select: { id: true, fullName: true, email: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ success: true, guardians: links.map((link) => link.guardian) });
  } catch (err) {
    next(err);
  }
}

/** POST /api/auth/guardian-invite */
async function createGuardianInvite(req, res, next) {
  try {
    const now = new Date();
    const activeInvite = await prisma.guardianLink.findFirst({
      where: {
        studentId: req.user.id,
        guardianId: null,
        status: 'PENDING',
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (activeInvite) {
      return res.json({
        success: true,
        inviteCode: activeInvite.inviteCode,
        expiresAt: activeInvite.expiresAt,
      });
    }

    const invite = await prisma.guardianLink.create({
      data: {
        studentId: req.user.id,
        inviteCode: crypto.randomBytes(12).toString('hex').toUpperCase(),
        status: 'PENDING',
        linkedVia: 'invite_code',
        expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
      },
    });

    res.status(201).json({
      success: true,
      inviteCode: invite.inviteCode,
      expiresAt: invite.expiresAt,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  register,
  login,
  refresh,
  registerDeviceToken,
  logout,
  me,
  changePassword,
  updateProfile,
  updateNotificationPreferences,
  listLinkedGuardians,
  createGuardianInvite,
};
