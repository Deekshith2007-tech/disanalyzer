const express = require('express');
const router = express.Router();
const {
  listBlocks,
  getBlock,
  createBlock,
  updateBlock,
  cancelBlock,
  getActiveBlock,
  distractionEventWebhook,
  getScreenShareIceServers,
  reportPageHidden,
} = require('../controllers/blockController');
const { authMiddleware, requireRole } = require('../middleware/auth');
const { handleValidationErrors } = require('../middleware/error');
const { body } = require('express-validator');

router.get('/', authMiddleware, listBlocks);
router.get('/active', authMiddleware, getActiveBlock);
router.post('/page-hidden', authMiddleware, requireRole('STUDENT'), reportPageHidden);
router.get('/:id', authMiddleware, getBlock);
router.get('/:id/screen-share/ice-servers', authMiddleware, getScreenShareIceServers);

router.post(
  '/',
  authMiddleware,
  requireRole('STUDENT'),
  [
    body('guardianId').notEmpty().withMessage('guardianId required'),
    body('startTime').isISO8601().withMessage('Valid startTime required'),
    body('endTime').isISO8601().withMessage('Valid endTime required'),
  ],
  handleValidationErrors,
  createBlock
);

router.patch('/:id', authMiddleware, updateBlock);
router.post('/:id/cancel', authMiddleware, cancelBlock);

// Webhook for Android client to report distraction events
router.post('/webhook/distraction-event', distractionEventWebhook);

module.exports = router;
