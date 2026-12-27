const express = require('express');
const router = express.Router();
const {
  verifyYouTube,
  verifyPDF,
  declareHardCopy,
  listVerifications,
} = require('../controllers/verificationController');
const { authMiddleware, requireRole } = require('../middleware/auth');

router.use(authMiddleware);

router.post(
  '/youtube',
  requireRole('STUDENT'),
  verifyYouTube
);
router.post(
  '/pdf',
  requireRole('STUDENT'),
  verifyPDF
);
router.post(
  '/hard-copy-declaration',
  requireRole('STUDENT'),
  declareHardCopy
);
router.get('/block/:blockId', listVerifications);

module.exports = router;
