import { Response } from 'express';
import { AuthRequest } from '../middleware/authMiddleware';
import { systemPrisma } from '../utils/prisma';
import { isSessionActive, revokeAuthSessions } from '../services/authSessionService';

const publicSession = {
  id: true, userId: true, createdAt: true, expiresAt: true, lastActiveAt: true,
  revokedAt: true, signInIp: true, latestIp: true, signInLocation: true,
  latestLocation: true, userAgent: true, impersonatedBy: true,
  credentialVersion: true, role: true,
  user: { select: { passwordHash: true, isActive: true, role: true } },
} as const;

async function targetUser(req: AuthRequest, res: Response): Promise<string | null> {
  const identity = req.user!;
  const requested = req.params.userId || identity.userId;
  if (requested !== identity.userId && (identity.role !== 'SUPER_ADMIN' || identity.impersonatedBy)) {
    res.status(403).json({ error: "Only school administrators can manage other users' sessions" });
    return null;
  }
  const user = await systemPrisma.user.findFirst({
    where: { id: requested, tenantId: identity.tenantId || 'SYSTEM' },
    select: { id: true },
  });
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return null;
  }
  return user.id;
}

export async function listSessionUsers(req: AuthRequest, res: Response) {
  try {
    if (req.user?.role !== 'SUPER_ADMIN' || req.user.impersonatedBy) {
      return res.status(403).json({ error: 'School administrator access required' });
    }
    const users = await systemPrisma.user.findMany({
      where: { tenantId: req.user.tenantId },
      select: { id: true, fullName: true, email: true },
      orderBy: { fullName: 'asc' },
      take: 1000,
    });
    res.json(users);
  } catch (error) {
    console.error('[Sessions] Failed to list users', error);
    res.status(500).json({ error: 'Failed to list users' });
  }
}

export async function listSessions(req: AuthRequest, res: Response) {
  try {
    const userId = await targetUser(req, res);
    if (!userId) return;
    const identity = req.user!;
    const sessions = await systemPrisma.authSession.findMany({
      where: {
        tenantId: identity.tenantId || 'SYSTEM', userId,
        expiresAt: { gte: new Date(Date.now() - 180 * 24 * 60 * 60 * 1000) },
      },
      select: publicSession,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    res.json(sessions.map(session => {
      const { credentialVersion, role, user, ...visible } = session;
      return {
        ...visible,
        isCurrent: session.id === identity.sessionId,
        isActive: isSessionActive({ ...visible, credentialVersion, role }, user),
      };
    }));
  } catch (error) {
    console.error('[Sessions] Failed to list sessions', error);
    res.status(500).json({ error: 'Failed to list sessions' });
  }
}

export async function revokeSessions(req: AuthRequest, res: Response) {
  try {
    const userId = await targetUser(req, res);
    if (!userId) return;
    const identity = req.user!;
    const tenantId = identity.tenantId || 'SYSTEM';
    const sessions = await systemPrisma.authSession.findMany({
      where: {
        tenantId, userId, revokedAt: null, expiresAt: { gt: new Date() },
        ...(req.params.sessionId
          ? { id: req.params.sessionId }
          : { id: { not: identity.sessionId } }),
      },
      select: { id: true },
    });
    if (req.params.sessionId && !sessions.length) {
      return res.status(404).json({ error: 'Active session not found' });
    }
    const ids = sessions.map(session => session.id);
    await revokeAuthSessions(tenantId, userId, ids);
    await systemPrisma.auditLog.create({
      data: {
        tenantId, userId: identity.userId, action: 'REVOKE_SESSIONS',
        entityType: 'AuthSession', entityId: userId,
        newValue: { sessionIds: ids, targetUserId: userId },
      },
    });
    res.json({ revoked: ids.length });
  } catch (error) {
    console.error('[Sessions] Failed to revoke sessions', error);
    res.status(500).json({ error: 'Failed to complete session revocation' });
  }
}

export async function logoutSession(req: AuthRequest, res: Response) {
  try {
    const identity = req.user!;
    await revokeAuthSessions(identity.tenantId || 'SYSTEM', identity.userId, [identity.sessionId!]);
    res.sendStatus(204);
  } catch (error) {
    console.error('[Sessions] Failed to sign out', error);
    res.status(500).json({ error: 'Failed to sign out session' });
  }
}
