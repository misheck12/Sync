import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { systemPrisma } from '../utils/prisma';

const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) => z.string().trim().max(max).optional();
const contactDetails = {
  name: text(120),
  school: text(200),
  email: z.string().trim().email().max(254),
  phone: text(50),
};
const contactSchema = z.object({
  ...contactDetails,
  message: text(4000),
  type: z.literal('demo').optional(),
});
const signupSchema = z.object({
  ...contactDetails,
  students: z.enum(['1-100', '101-300', '301-500', '501-1000', '1001+']),
  role: optionalText(100),
  location: optionalText(200),
  planId: text(100),
  planName: text(120),
  planTier: text(100),
  billingCycle: z.enum(['monthly', 'yearly']),
  currency: z.enum(['ZMW', 'USD']),
});

export const submitWebsiteContact = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { type: _type, ...data } = contactSchema.parse(req.body);
    await systemPrisma.websiteRequest.create({ data: { ...data, type: 'CONTACT' } });
    return res.status(201).json({ success: true });
  } catch (error) {
    return next(error);
  }
};

export const submitWebsiteSignup = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = signupSchema.parse(req.body);
    const created = await systemPrisma.websiteRequest.create({ data: { ...data, type: 'SIGNUP' } });
    return res.status(201).json({ success: true, referenceId: created.id });
  } catch (error) {
    return next(error);
  }
};

export const listWebsiteRequests = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const query = z.object({ cursor: text(100).optional() }).parse(req.query);
    const items = await systemPrisma.websiteRequest.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 51,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const hasMore = items.length > 50;
    const requests = items.slice(0, 50);
    return res.json({ requests, nextCursor: hasMore ? requests[requests.length - 1].id : null });
  } catch (error) {
    return next(error);
  }
};

export const updateWebsiteRequest = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { status } = z.object({ status: z.enum(['NEW', 'REVIEWED']) }).parse(req.body);
    const request = await systemPrisma.websiteRequest.update({
      where: { id: req.params.id },
      data: { status },
    });
    return res.json(request);
  } catch (error) {
    return next(error);
  }
};
