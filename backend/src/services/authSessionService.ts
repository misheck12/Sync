import { createHash } from 'crypto';
import { isIP } from 'net';
import { Request } from 'express';
import { CityResponse, Reader, open } from 'maxmind';
import { Server } from 'socket.io';
import { AuthSession, User } from '@prisma/client';
import { systemPrisma } from '../utils/prisma';

let locations: Reader<CityResponse> | undefined;
let socketServer: Server | undefined;
const credentialVersion = (hash: string) => createHash('sha256').update(hash).digest('hex');

export async function initializeSessionLocations() {
  locations = undefined;
  const path = process.env.GEOIP_CITY_DATABASE_PATH;
  if (path) locations = await open<CityResponse>(path, { watchForUpdates: true, watchForUpdatesNonPersistent: true });
  else console.warn('[Sessions] GEOIP_CITY_DATABASE_PATH is not configured; location will be unavailable.');
}

export function requestIp(req: Request): string | null {
  const value = req.ip || req.socket.remoteAddress;
  const normalized = value?.replace(/^::ffff:/, '');
  return normalized && isIP(normalized) ? normalized : null;
}

export function locateIp(ip: string | null): string | null {
  if (!ip || !locations) return null;
  const record = locations.get(ip);
  if (!record) return null;
  return [record.city?.names?.en, record.subdivisions?.[0]?.names?.en, record.country?.names?.en]
    .filter(Boolean).join(', ') || null;
}

export async function createAuthSession(
  req: Request,
  user: { id: string; tenantId: string; passwordHash: string; role: string },
  impersonatedBy?: string,
) {
  const ip = requestIp(req);
  const location = locateIp(ip);
  return systemPrisma.authSession.create({
    data: {
      userId: user.id, tenantId: user.tenantId,
      role: user.role, credentialVersion: credentialVersion(user.passwordHash),
      impersonatedBy, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      signInIp: ip, latestIp: ip, signInLocation: location, latestLocation: location,
      userAgent: req.get('User-Agent')?.slice(0, 512) || null,
    },
  });
}

export interface SessionIdentity {
  userId: string;
  tenantId?: string;
  role: string;
  sessionId?: string;
  impersonatedBy?: string;
}

export function isSessionActive(session: Pick<AuthSession, 'revokedAt' | 'expiresAt' | 'credentialVersion' | 'role'>,
  user: Pick<User, 'isActive' | 'passwordHash' | 'role'>): boolean {
  return !session.revokedAt && session.expiresAt > new Date() && user.isActive &&
    session.role === user.role && session.credentialVersion === credentialVersion(user.passwordHash);
}

export async function validateAuthSession(identity: SessionIdentity, req?: Request,
  recordActivity = Boolean(req)): Promise<boolean> {
  if (!identity.sessionId) return false;
  const session = await systemPrisma.authSession.findUnique({
    where: { id: identity.sessionId },
    include: { user: true },
  });
  if (!session || session.userId !== identity.userId ||
      session.tenantId !== (identity.tenantId || 'SYSTEM') ||
      session.role !== identity.role || session.user.role !== identity.role ||
      session.impersonatedBy !== (identity.impersonatedBy || null) ||
      !isSessionActive(session, session.user)) {
    return false;
  }
  if (session.impersonatedBy) {
    const operator = await systemPrisma.user.findFirst({
      where: { id: session.impersonatedBy, role: 'PLATFORM_ADMIN', isActive: true },
    });
    if (!operator) return false;
  }
  const ip = req ? requestIp(req) : session.latestIp;
  if (recordActivity && (Date.now() - session.lastActiveAt.getTime() >= 60_000 || ip !== session.latestIp)) {
    await systemPrisma.authSession.updateMany({
      where: { id: session.id, revokedAt: null },
      data: {
        lastActiveAt: new Date(),
        ...(req ? { latestIp: ip, latestLocation: locateIp(ip) } : {}),
      },
    });
  }
  return true;
}

export function setSessionSocketServer(io: Server) {
  socketServer = io;
}

export async function revokeAuthSessions(tenantId: string, userId: string, ids: string[]) {
  await systemPrisma.authSession.updateMany({
    where: { tenantId, userId, id: { in: ids }, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  for (const id of ids) socketServer?.in(`session:${id}`).disconnectSockets(true);
}

export async function preserveSessionAfterPasswordChange(tenantId: string, userId: string,
  sessionId: string, passwordHash: string) {
  await systemPrisma.authSession.updateMany({
    where: { tenantId, userId, id: sessionId, revokedAt: null, impersonatedBy: null },
    data: { credentialVersion: credentialVersion(passwordHash) },
  });
  const others = await systemPrisma.authSession.findMany({
    where: { tenantId, userId, id: { not: sessionId }, revokedAt: null },
    select: { id: true },
  });
  await revokeAuthSessions(tenantId, userId, others.map(session => session.id));
}

export async function purgeSessionHistory() {
  await systemPrisma.authSession.deleteMany({
    where: { expiresAt: { lt: new Date(Date.now() - 180 * 24 * 60 * 60 * 1000) } },
  });
}
