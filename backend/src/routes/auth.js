const express = require('express');
const router = express.Router();
const {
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
} = require('../controllers/authController');
const { authMiddleware, optionalAuth, requireRole } = require('../middleware/auth');
const { handleValidationErrors } = require('../middleware/error');
const { body } = require('express-validator');

router.post(
  '/register',
  [
    body('fullName').notEmpty().withMessage('Full name required'),
    body('role').isIn(['STUDENT', 'GUARDIAN']).withMessage('Invalid role'),
    body('password')
      .isLength({ min: 6 })
      .withMessage('Password must be at least 6 chars'),
  ],
  handleValidationErrors,
  register
);

router.post(
  '/login',
  [body('password').notEmpty().withMessage('Password required')],
  handleValidationErrors,
  login
);

router.post('/refresh', refresh);
router.post('/device-token', authMiddleware, registerDeviceToken);
router.post('/logout', authMiddleware, logout);
router.get('/me', authMiddleware, me);
router.get('/linked-guardians', authMiddleware, requireRole('STUDENT'), listLinkedGuardians);
router.post('/guardian-invite', authMiddleware, requireRole('STUDENT'), createGuardianInvite);
router.patch(
  '/password',
  authMiddleware,
  [
    body('currentPassword').notEmpty().withMessage('Current password required'),
    body('newPassword').isLength({ min: 6 }).withMessage('New password must be at least 6 characters'),
  ],
  handleValidationErrors,
  changePassword
);
router.patch(
  '/profile',
  authMiddleware,
  [
    body('currentPassword').notEmpty().withMessage('Current password required'),
    body('fullName').optional().isString().withMessage('Full name must be text'),
    body('email').optional({ nullable: true, checkFalsy: true }).isEmail().withMessage('Valid email required'),
    body('phone').optional({ nullable: true, checkFalsy: true }).isString().withMessage('Phone must be text'),
  ],
  handleValidationErrors,
  updateProfile
);
router.patch('/notification-preferences', authMiddleware, updateNotificationPreferences);

module.exports = router;
