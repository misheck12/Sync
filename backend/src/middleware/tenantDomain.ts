import { NextFunction, Request, Response } from 'express';
import { Tenant } from '@prisma/client';
import { systemPrisma } from '../utils/prisma';

const reservedSubdomains = new Set(['www', 'api', 'ops', 'demo', 'mail', 'cname']);

export const tenantDomainRoutingEnabled = () => process.env.TENANT_DOMAIN_ROUTING_ENABLED === 'true';

export const getTenantPortalBaseDomain = () =>
  (process.env.TENANT_PORTAL_BASE_DOMAIN || 'syncsos.com').trim().toLowerCase();

export const isValidPortalSlug = (slug: string) =>
  !reservedSubdomains.has(slug) && /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(slug);

export const getTenantPortalUrl = (slug: string) =>
  tenantDomainRoutingEnabled() && isValidPortalSlug(slug)
    ? `https://${slug}.${getTenantPortalBaseDomain()}`
    : null;

export const resolveTenantDomain = async (req: Request, res: Response, next: NextFunction) => {
  if (!tenantDomainRoutingEnabled()) return next();

  const host = (req.headers.host || '').toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
  const baseDomain = getTenantPortalBaseDomain();
  const sharedHosts = [
    'localhost', '127.0.0.1', baseDomain, `www.${baseDomain}`, `ops.${baseDomain}`,
    ...(process.env.TENANT_DOMAIN_SHARED_HOSTS || '').split(',').map(value => value.trim().toLowerCase()),
  ];
  if (sharedHosts.includes(host)) return next();
  if (!host || !/^[a-z0-9.-]+$/.test(host)) {
    return res.status(400).json({ error: 'Invalid portal hostname' });
  }

  try {
    let tenant: Tenant | null;
    if (host.endsWith(`.${baseDomain}`)) {
      const slug = host.slice(0, -(baseDomain.length + 1));
      if (!isValidPortalSlug(slug)) {
        return res.status(404).json({ error: 'School portal not found' });
      }
      tenant = await systemPrisma.tenant.findUnique({ where: { slug } });
    } else {
      tenant = await systemPrisma.tenant.findUnique({ where: { domain: host } });
      if (tenant?.domainStatus !== 'VERIFIED') tenant = null;
    }

    if (!tenant || tenant.status === 'SUSPENDED') {
      return res.status(404).json({ error: 'School portal not found' });
    }

    const slugHeader = req.get('x-tenant-slug');
    const idHeader = req.get('x-tenant-id');
    if ((slugHeader && slugHeader.trim().toLowerCase() !== tenant.slug) ||
        (idHeader && idHeader.trim() !== tenant.id)) {
      return res.status(403).json({ error: 'Tenant does not match portal hostname' });
    }

    res.locals.domainTenant = tenant;
    return next();
  } catch (error) {
    console.error('Tenant domain resolution failed:', error);
    return res.status(503).json({ error: 'Unable to resolve school portal' });
  }
};
