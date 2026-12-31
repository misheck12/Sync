import { afterAll, afterEach, beforeAll, describe, expect, it, jest } from '@jest/globals';
import express from 'express';
import { request } from 'http';
import type { AddressInfo } from 'net';
import jwt from 'jsonwebtoken';
import websiteRoutes from '../src/routes/websiteRoutes';
import platformRoutes from '../src/routes/platformRoutes';
import { errorHandler } from '../src/middleware/errorHandler';
import { systemPrisma } from '../src/utils/prisma';
import * as sessionService from '../src/services/authSessionService';

let server: ReturnType<ReturnType<typeof express>['listen']>;
let port: number;
const send = (method: string, path: string, body?: object, token?: string) =>
  new Promise<{ status: number | undefined; body: Record<string, unknown> }>((resolve, reject) => {
    const req = request({
      hostname: '127.0.0.1', port, path, method,
      headers: {
        Host: 'ops.syncsos.com',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    }, response => {
      let payload = '';
      response.setEncoding('utf8');
      response.on('data', chunk => { payload += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, body: JSON.parse(payload) }));
    });
    req.on('error', reject);
    req.end(body ? JSON.stringify(body) : undefined);
  });

beforeAll(async () => {
  process.env.PLATFORM_ALLOWED_HOSTS = 'ops.syncsos.com';
  const app = express();
  app.use(express.json());
  app.use('/website', websiteRoutes);
  app.use('/platform', platformRoutes);
  app.use(errorHandler);
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  port = (server.address() as AddressInfo).port;
});

afterEach(() => { jest.restoreAllMocks(); });
afterAll(async () => {
  delete process.env.PLATFORM_ALLOWED_HOSTS;
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
});

const details = { name: 'Test Person', school: 'Test School', email: 'person@example.test', phone: '123456' };

describe('website requests', () => {
  it('stores valid contact and signup submissions without creating a school', async () => {
    const create = jest.spyOn(systemPrisma.websiteRequest, 'create').mockResolvedValue({ id: 'ref1' } as never);
    const tenantCreate = jest.spyOn(systemPrisma.tenant, 'create');
    const contact = await send('POST', '/website/contact', { ...details, type: 'demo', message: 'Please contact us' });
    const signup = await send('POST', '/website/signup', {
      ...details, students: '101-300', role: 'Owner', location: 'Lusaka',
      planId: 'STARTER', planName: 'Starter', planTier: 'STARTER', billingCycle: 'monthly', currency: 'ZMW',
      amount: 0, paymentMethod: 'pay_later',
    });
    expect(contact.status).toBe(201);
    expect(signup.body).toEqual({ success: true, referenceId: 'ref1' });
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[0][0].data).toMatchObject({ type: 'CONTACT', school: 'Test School' });
    expect(create.mock.calls[1][0].data).toMatchObject({ type: 'SIGNUP', planTier: 'STARTER' });
    expect(tenantCreate).not.toHaveBeenCalled();
  });

  it('rejects invalid submissions without storing them', async () => {
    const create = jest.spyOn(systemPrisma.websiteRequest, 'create');
    expect((await send('POST', '/website/contact', { ...details, email: 'invalid', message: 'Hi' })).status).toBe(400);
    expect((await send('POST', '/website/signup', { ...details, students: 'invalid' })).status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it('only lets platform administrators review requests', async () => {
    jest.spyOn(sessionService, 'validateAuthSession').mockResolvedValue(true);
    const list = jest.spyOn(systemPrisma.websiteRequest, 'findMany').mockResolvedValue([]);
    expect((await send('GET', '/platform/website-requests')).status).toBe(401);
    const token = jwt.sign({ userId: 'ops', role: 'PLATFORM_ADMIN' }, process.env.JWT_SECRET!);
    const response = await send('GET', '/platform/website-requests', undefined, token);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ requests: [], nextCursor: null });
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('uses a stable cursor and validates review status', async () => {
    jest.spyOn(sessionService, 'validateAuthSession').mockResolvedValue(true);
    const list = jest.spyOn(systemPrisma.websiteRequest, 'findMany').mockResolvedValue([]);
    const update = jest.spyOn(systemPrisma.websiteRequest, 'update').mockResolvedValue({ id: 'ref1', status: 'REVIEWED' } as never);
    const token = jwt.sign({ userId: 'ops', role: 'PLATFORM_ADMIN' }, process.env.JWT_SECRET!);
    await send('GET', '/platform/website-requests?cursor=ref1', undefined, token);
    expect(list.mock.calls[0][0]).toMatchObject({ cursor: { id: 'ref1' }, skip: 1, take: 51 });
    expect((await send('PATCH', '/platform/website-requests/ref1', { status: 'DONE' }, token)).status).toBe(400);
    expect((await send('PATCH', '/platform/website-requests/ref1', { status: 'REVIEWED' }, token)).status).toBe(200);
    expect(update).toHaveBeenCalledTimes(1);
  });
});
