const express = require('express');
const router = express.Router();
const {
  listStudents,
  getStudentBlocks,
  listAlerts,
  respondToAlert,
} = require('../controllers/guardianController');
const { authMiddleware, requireRole } = require('../middleware/auth');

router.use(authMiddleware, requireRole('GUARDIAN'));

router.get('/students', listStudents);
router.get('/students/:studentId/blocks', getStudentBlocks);
router.get('/alerts', listAlerts);
router.post('/alerts/:id/respond', respondToAlert);

module.exports = router;
