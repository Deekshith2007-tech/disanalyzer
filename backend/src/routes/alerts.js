const express = require('express');
const router = express.Router();
const { listAlerts, respondToAlert } = require('../controllers/guardianController');
const { authMiddleware, requireRole } = require('../middleware/auth');

router.use(authMiddleware, requireRole('GUARDIAN'));

router.get('/', listAlerts);
router.post('/:id/respond', respondToAlert);

module.exports = router;
