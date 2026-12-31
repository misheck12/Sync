import { Router } from 'express';
import { login, register } from '../controllers/authController';
import { authLimiter } from '../middleware/rateLimiter';
import { authenticateToken, authorizeRole } from '../middleware/authMiddleware';
import { listSessions, listSessionUsers, revokeSessions, logoutSession } from '../controllers/sessionController';

const router = Router();

router.post('/login', authLimiter, login);
router.post('/register', authenticateToken, authorizeRole(['SUPER_ADMIN']), authLimiter, register);
router.post('/logout', authenticateToken, logoutSession);
router.get('/sessions', authenticateToken, listSessions);
router.delete('/sessions/others', authenticateToken, revokeSessions);
router.delete('/sessions/:sessionId', authenticateToken, revokeSessions);
router.get('/session-users', authenticateToken, listSessionUsers);
router.get('/users/:userId/sessions', authenticateToken, listSessions);
router.delete('/users/:userId/sessions/others', authenticateToken, revokeSessions);
router.delete('/users/:userId/sessions/:sessionId', authenticateToken, revokeSessions);

export default router;
