import { afterAll, afterEach, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { Tenant } from '@prisma/client';
import express from 'express';
import type { AddressInfo } from 'net';
import { request } from 'http';
import jwt from 'jsonwebtoken';
import { resolveTenantDomain } from '../src/middleware/tenantDomain';
import { authenticateToken } from '../src/middleware/authMiddleware';
import { requirePublicTenant } from '../src/middleware/publicTenantContext';
import { getCurrentTenantId } from '../src/middleware/tenantContext';
import { login } from '../src/controllers/authController';
import { hashPassword } from '../src/utils/auth';
import { prisma, systemPrisma } from '../src/utils/prisma';
import * as sessionService from '../src/services/authSessionService';

const tenant = {
  id: 'tenant-a',
  slug: 'bethel',
  status: 'ACTIVE',
  domain: 'portal.school.example',
  domainStatus: 'VERIFIED',
} as Tenant;

let server: ReturnType<ReturnType<typeof express>['listen']>;
let port: number;

const send = (path: string, host: string, headers: Record<string, string> = {}, body?: string) =>
  new Promise<{ status: number | undefined; body: Record<string, unknown> }>((resolve, reject) => {
    const req = request({
      hostname: '127.0.0.1', port, path, method: body ? 'POST' : 'GET',
      headers: { Host: host, ...headers },
    }, response => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', chunk => { body += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, body: JSON.parse(body) }));
    });
    req.on('error', reject);
    req.end(body);
  });
const get = (path: string, host: string, headers: Record<string, string> = {}) => send(path, host, headers);

beforeAll(async () => {
  process.env.TENANT_DOMAIN_ROUTING_ENABLED = 'true';
  process.env.TENANT_PORTAL_BASE_DOMAIN = 'syncsos.com';
  const app = express();
  app.use(express.json());
  app.use(resolveTenantDomain);
  app.post('/login', login);
  app.get('/public', requirePublicTenant, (_req, res) => res.json({ tenant: getCurrentTenantId() }));
  app.get('/private', authenticateToken, (_req, res) => res.json({ tenant: getCurrentTenantId() }));
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  port = (server.address() as AddressInfo).port;
});

afterEach(() => {
  jest.restoreAllMocks();
});

afterAll(async () => {
  delete process.env.TENANT_DOMAIN_ROUTING_ENABLED;
  delete process.env.TENANT_PORTAL_BASE_DOMAIN;
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
});

describe('portal hostname routing', () => {
  it('resolves a default school portal from its slug', async () => {
    const lookup = jest.spyOn(systemPrisma.tenant, 'findUnique').mockResolvedValue(tenant);
    const response = await get('/public', 'bethel.syncsos.com');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ tenant: 'tenant-a' });
    expect(lookup).toHaveBeenCalledWith({ where: { slug: 'bethel' } });
  });

  it('resolves a verified custom domain by its complete hostname', async () => {
    const lookup = jest.spyOn(systemPrisma.tenant, 'findUnique').mockResolvedValue(tenant);
    const response = await get('/public', 'portal.school.example');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ tenant: 'tenant-a' });
    expect(lookup).toHaveBeenCalledWith({ where: { domain: 'portal.school.example' } });
  });

  it('rejects unknown and unverified domains and reserved subdomains', async () => {
    const lookup = jest.spyOn(systemPrisma.tenant, 'findUnique').mockResolvedValue({
      ...tenant, domainStatus: 'PENDING_DNS',
    });
    expect((await get('/public', 'portal.school.example')).status).toBe(404);
    lookup.mockResolvedValue(null);
    expect((await get('/public', 'unknown.syncsos.com')).status).toBe(404);
    expect((await get('/public', 'api.syncsos.com')).status).toBe(404);
  });

  it('rejects conflicting tenant headers and tokens', async () => {
    jest.spyOn(systemPrisma.tenant, 'findUnique').mockResolvedValue(tenant);
    const conflict = await get('/public', 'bethel.syncsos.com', { 'X-Tenant-Slug': 'other-school' });
    expect(conflict.status).toBe(403);

    const token = jwt.sign({ userId: 'user-b', role: 'TEACHER', tenantId: 'tenant-b' }, process.env.JWT_SECRET!);
    const replay = await get('/private', 'bethel.syncsos.com', { Authorization: `Bearer ${token}` });
    expect(replay.status).toBe(403);
  });

  it('accepts a matching token and does not trust a forwarded hostname', async () => {
    jest.spyOn(sessionService, 'validateAuthSession').mockResolvedValue(true);
    const lookup = jest.spyOn(systemPrisma.tenant, 'findUnique').mockResolvedValue(tenant);
    const token = jwt.sign({ userId: 'user-a', role: 'TEACHER', tenantId: 'tenant-a' }, process.env.JWT_SECRET!);
    const response = await get('/private', 'bethel.syncsos.com', {
      Authorization: `Bearer ${token}`,
      'X-Forwarded-Host': 'other.syncsos.com',
    });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ tenant: 'tenant-a' });
    expect(lookup).toHaveBeenCalledWith({ where: { slug: 'bethel' } });
  });

  it('logs in on a verified custom hostname without a tenant slug header', async () => {
    jest.spyOn(systemPrisma.authSession, 'create').mockResolvedValue({ id: 'session-a' } as never);
    jest.spyOn(systemPrisma.tenant, 'findUnique').mockResolvedValue(tenant);
    jest.spyOn(prisma.user, 'findFirst').mockResolvedValue({
      id: 'user-a', email: 'admin@school.example', isActive: true, tenantId: 'tenant-a',
      passwordHash: await hashPassword('password123'), role: 'SUPER_ADMIN',
    } as never);
    jest.spyOn(prisma.auditLog, 'create').mockResolvedValue({} as never);
    const response = await send('/login', 'portal.school.example', { 'Content-Type': 'application/json' },
      JSON.stringify({ email: 'admin@school.example', password: 'password123' }));
    expect(response.status).toBe(200);
    expect(response.body.user).toMatchObject({ tenantId: 'tenant-a', tenant: { slug: 'bethel' } });
  });

  it('fails explicitly when tenant lookup fails', async () => {
    jest.spyOn(systemPrisma.tenant, 'findUnique').mockRejectedValue(new Error('database unavailable'));
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await get('/public', 'bethel.syncsos.com');
    expect(response.status).toBe(503);
    expect(log).toHaveBeenCalled();
  });
});
