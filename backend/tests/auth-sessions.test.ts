import { createHash } from 'crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, jest } from '@jest/globals';
import express from 'express';
import { AddressInfo } from 'net';
import { request } from 'http';
import jwt from 'jsonwebtoken';
import { AuthSession, User } from '@prisma/client';
import authRoutes from '../src/routes/authRoutes';
import { systemPrisma } from '../src/utils/prisma';
import {
  createAuthSession, initializeSessionLocations, locateIp, purgeSessionHistory,
  preserveSessionAfterPasswordChange,
  requestIp, revokeAuthSessions, setSessionSocketServer, validateAuthSession,
} from '../src/services/authSessionService';
import { Server } from 'socket.io';
import * as maxmind from 'maxmind';

const passwordHash = 'stored-bcrypt-hash';
const account = {
  id: 'user-a', tenantId: 'school-a', role: 'TEACHER',
  passwordHash, isActive: true,
} as User;
const current = (): AuthSession & { user: User } => ({
  id: 'session-a', userId: account.id, tenantId: account.tenantId,
  role: account.role, user: account,
  credentialVersion: createHash('sha256').update(passwordHash).digest('hex'),
  createdAt: new Date(), lastActiveAt: new Date(),
  expiresAt: new Date(Date.now() + 3_600_000), revokedAt: null,
  signInIp: '203.0.113.42', latestIp: '203.0.113.42',
  signInLocation: null, latestLocation: null, userAgent: 'test',
  impersonatedBy: null,
});
const identity = { userId: account.id, tenantId: account.tenantId, role: account.role, sessionId: 'session-a' };

afterEach(() => { jest.restoreAllMocks(); });

describe('authoritative session validation', () => {
  it('rejects legacy tokens, revoked/expired sessions, and tenant or user replay', async () => {
    const lookup = jest.spyOn(systemPrisma.authSession, 'findUnique');
    expect(await validateAuthSession({ ...identity, sessionId: undefined })).toBe(false);
    expect(lookup).not.toHaveBeenCalled();
    for (const changes of [
      { revokedAt: new Date() }, { expiresAt: new Date(0) },
      { userId: 'other' }, { tenantId: 'other-school' }, { role: 'SUPER_ADMIN' },
    ]) {
      lookup.mockResolvedValue({ ...current(), ...changes });
      expect(await validateAuthSession(identity)).toBe(false);
    }
    lookup.mockResolvedValue(null);
    expect(await validateAuthSession(identity)).toBe(false);
  });

  it('rejects disabled accounts and password or role changes', async () => {
    const lookup = jest.spyOn(systemPrisma.authSession, 'findUnique');
    for (const changes of [
      { isActive: false }, { passwordHash: 'changed-hash' }, { role: 'BURSAR' as const },
    ]) {
      const fixture = { ...current(), user: { ...account, ...changes } };
      lookup.mockResolvedValue(fixture);
      expect(await validateAuthSession(identity)).toBe(false);
    }
  });

  it('throttles activity writes but captures a changed network immediately', async () => {
    jest.spyOn(systemPrisma.authSession, 'findUnique').mockResolvedValue(current());
    const update = jest.spyOn(systemPrisma.authSession, 'updateMany').mockResolvedValue({ count: 1 });
    expect(await validateAuthSession(identity)).toBe(true);
    expect(update).not.toHaveBeenCalled();
    const app = express();
    app.get('/', async (req, res) => {
      await validateAuthSession(identity, req);
      res.sendStatus(204);
    });
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server.once('listening', resolve));
    try {
      await send(server, 'GET', '/');
      expect(update.mock.calls[0][0].data).toMatchObject({ latestIp: '127.0.0.1', latestLocation: null });
    } finally {
      await close(server);
    }
  });

  it('does not count background socket validity checks as user activity', async () => {
    const session = { ...current(), lastActiveAt: new Date(0) };
    jest.spyOn(systemPrisma.authSession, 'findUnique').mockResolvedValue(session);
    const update = jest.spyOn(systemPrisma.authSession, 'updateMany').mockResolvedValue({ count: 1 });
    expect(await validateAuthSession(identity)).toBe(true);
    expect(update).not.toHaveBeenCalled();
    expect(await validateAuthSession(identity, undefined, true)).toBe(true);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('creates distinct server sessions without persisting bearer tokens', async () => {
    const create = jest.spyOn(systemPrisma.authSession, 'create').mockResolvedValue(current());
    const app = express();
    app.get('/', async (req, res) => {
      await createAuthSession(req, account);
      res.sendStatus(204);
    });
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server.once('listening', resolve));
    try {
      await send(server, 'GET', '/');
      const data = create.mock.calls[0][0].data;
      expect(data).toMatchObject({
        userId: 'user-a', tenantId: 'school-a', signInIp: '127.0.0.1',
        latestIp: '127.0.0.1', signInLocation: null,
      });
      expect(data).not.toHaveProperty('token');
      expect(data).not.toHaveProperty('id');
    } finally {
      await close(server);
    }
  });

  it('revokes only the scoped sessions and disconnects their socket rooms', async () => {
    const update = jest.spyOn(systemPrisma.authSession, 'updateMany').mockResolvedValue({ count: 1 });
    const disconnectSockets = jest.fn();
    const room = jest.fn().mockReturnValue({ disconnectSockets });
    setSessionSocketServer({ in: room } as unknown as Server);
    await revokeAuthSessions('school-a', 'user-a', ['session-a']);
    expect(update.mock.calls[0][0].where).toEqual({
      tenantId: 'school-a', userId: 'user-a', id: { in: ['session-a'] }, revokedAt: null,
    });
    expect(room).toHaveBeenCalledWith('session:session-a');
    expect(disconnectSockets).toHaveBeenCalledWith(true);
  });

  it('keeps the password-changing session valid and revokes all others', async () => {
    const update = jest.spyOn(systemPrisma.authSession, 'updateMany').mockResolvedValue({ count: 1 });
    jest.spyOn(systemPrisma.authSession, 'findMany').mockResolvedValue([{ id: 'other-session' }] as AuthSession[]);
    await preserveSessionAfterPasswordChange('school-a', 'user-a', 'session-a', 'new-password-hash');
    expect(update.mock.calls[0][0]).toMatchObject({
      where: { id: 'session-a', userId: 'user-a', tenantId: 'school-a', impersonatedBy: null },
      data: { credentialVersion: createHash('sha256').update('new-password-hash').digest('hex') },
    });
    expect(update.mock.calls[1][0]).toMatchObject({
      where: { userId: 'user-a', tenantId: 'school-a', id: { in: ['other-session'] } },
      data: { revokedAt: expect.any(Date) },
    });
  });

  it('deletes only history beyond the agreed 180-day expiry retention', async () => {
    const remove = jest.spyOn(systemPrisma.authSession, 'deleteMany').mockResolvedValue({ count: 0 });
    const before = Date.now();
    await purgeSessionHistory();
    const cutoff = remove.mock.calls[0][0]?.where?.expiresAt as { lt: Date };
    expect(before - cutoff.lt.getTime()).toBeCloseTo(180 * 24 * 60 * 60 * 1000, -2);
  });
});

type TestServer = ReturnType<ReturnType<typeof express>['listen']>;
function close(server: TestServer) {
  return new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}
function send(server: TestServer, method: string, path: string, token?: string) {
  return new Promise<{ status: number | undefined; body: unknown }>((resolve, reject) => {
    const req = request({
      hostname: '127.0.0.1', port: (server.address() as AddressInfo).port, method, path,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'X-Forwarded-For': '8.8.8.8' },
    }, response => {
      let body = '';
      response.on('data', chunk => { body += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, body: body ? JSON.parse(body) : null }));
    });
    req.on('error', reject);
    req.end();
  });
}

describe('session endpoints and network attribution', () => {
  let server: TestServer;
  beforeAll(async () => {
    const app = express();
    app.use('/auth', authRoutes);
    app.get('/ip', (req, res) => res.json({ ip: requestIp(req) }));
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server.once('listening', resolve));
  });
  afterAll(async () => { await close(server); });

  function allow(identityOverride = identity) {
    const fixture = {
      ...current(), role: identityOverride.role,
      user: { ...account, role: identityOverride.role as User['role'] },
    };
    jest.spyOn(systemPrisma.authSession, 'findUnique').mockResolvedValue(fixture);
    jest.spyOn(systemPrisma.authSession, 'updateMany').mockResolvedValue({ count: 1 });
    jest.spyOn(systemPrisma.tenant, 'findUnique').mockResolvedValue({
      id: 'school-a', status: 'ACTIVE', maintenanceMode: false,
    } as never);
    return jwt.sign(identityOverride, process.env.JWT_SECRET!);
  }

  it('ignores forged forwarded IP headers and reports unavailable location honestly', async () => {
    const response = await send(server, 'GET', '/ip');
    expect(response.body).toEqual({ ip: '127.0.0.1' });
    expect(locateIp('127.0.0.1')).toBeNull();
    expect(locateIp(null)).toBeNull();
  });

  it('returns public metadata but never password fingerprints or hashes', async () => {
    const token = allow();
    jest.spyOn(systemPrisma.user, 'findFirst').mockResolvedValue(account);
    jest.spyOn(systemPrisma.authSession, 'findMany').mockResolvedValue([current()]);
    const response = await send(server, 'GET', '/auth/sessions', token);
    expect(response.status).toBe(200);
    expect(response.body).toEqual([expect.objectContaining({ isCurrent: true, isActive: true, signInIp: '203.0.113.42' })]);
    expect(JSON.stringify(response.body)).not.toContain('credentialVersion');
    expect(JSON.stringify(response.body)).not.toContain('passwordHash');
  });

  it('denies non-admin access to other users before querying sessions', async () => {
    const token = allow();
    const list = jest.spyOn(systemPrisma.authSession, 'findMany');
    expect((await send(server, 'GET', '/auth/users/other/sessions', token)).status).toBe(403);
    expect(list).not.toHaveBeenCalled();
  });

  it('prevents school admins from viewing another school’s user', async () => {
    const token = allow({ ...identity, role: 'SUPER_ADMIN' });
    const lookup = jest.spyOn(systemPrisma.user, 'findFirst').mockResolvedValue(null);
    expect((await send(server, 'GET', '/auth/users/other/sessions', token)).status).toBe(404);
    expect(lookup).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'other', tenantId: 'school-a' },
    }));
  });

  it('keeps the current session when revoking all others and audits the action', async () => {
    const token = allow();
    jest.spyOn(systemPrisma.user, 'findFirst').mockResolvedValue(account);
    const list = jest.spyOn(systemPrisma.authSession, 'findMany').mockResolvedValue([{ id: 'session-b' }] as AuthSession[]);
    const audit = jest.spyOn(systemPrisma.auditLog, 'create').mockResolvedValue({} as never);
    expect((await send(server, 'DELETE', '/auth/sessions/others', token)).status).toBe(200);
    expect(list.mock.calls[0][0]?.where).toMatchObject({
      userId: 'user-a', tenantId: 'school-a', id: { not: 'session-a' },
    });
    expect(audit.mock.calls[0][0].data).toMatchObject({ action: 'REVOKE_SESSIONS', userId: 'user-a' });
  });

  it('logs out by revoking the authenticated session on the server', async () => {
    const token = allow();
    const response = await send(server, 'POST', '/auth/logout', token);
    expect(response.status).toBe(204);
    expect(systemPrisma.authSession.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { tenantId: 'school-a', userId: 'user-a', id: { in: ['session-a'] }, revokedAt: null },
    }));
  });

  it('fails closed when session storage is unavailable', async () => {
    jest.spyOn(systemPrisma.authSession, 'findUnique').mockRejectedValue(new Error('offline'));
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const token = jwt.sign(identity, process.env.JWT_SECRET!);
    expect((await send(server, 'GET', '/auth/sessions', token)).status).toBe(503);
  });

  it('rejects an invalid configured location database instead of hiding a setup error', async () => {
    process.env.GEOIP_CITY_DATABASE_PATH = 'C:\\nonexistent-session-test\\City.mmdb';
    try {
      await expect(initializeSessionLocations()).rejects.toThrow();
    } finally {
      delete process.env.GEOIP_CITY_DATABASE_PATH;
    }
  });

  it('resolves city/region/country locally and leaves unknown addresses unavailable', async () => {
    const get = jest.fn<(ip: string) => maxmind.CityResponse | null>().mockImplementation(ip => ip === '203.0.113.42' ? {
      city: { geoname_id: 1, names: { en: 'Lusaka' } },
      subdivisions: [{ geoname_id: 2, iso_code: '09', names: { en: 'Lusaka Province' } }],
      country: { geoname_id: 3, iso_code: 'ZM', names: { en: 'Zambia' } },
    } : null);
    jest.spyOn(maxmind, 'open').mockResolvedValue({ get } as never);
    process.env.GEOIP_CITY_DATABASE_PATH = 'C:\\geoip-test\\City.mmdb';
    try {
      await initializeSessionLocations();
      expect(locateIp('203.0.113.42')).toBe('Lusaka, Lusaka Province, Zambia');
      expect(locateIp('127.0.0.1')).toBeNull();
    } finally {
      delete process.env.GEOIP_CITY_DATABASE_PATH;
      jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      await initializeSessionLocations();
    }
  });
});
