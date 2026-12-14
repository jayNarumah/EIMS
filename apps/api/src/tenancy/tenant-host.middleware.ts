import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { normalizeHostname, TenantResolutionError } from '@plentywise/tenant-context';
import { LandlordRegistryService } from '../control-plane/landlord-registry.service';
import { requestTenantStorage } from './request-tenant.context';

const PLATFORM_HOSTS = new Set(
  (process.env.PLATFORM_HOSTS ?? 'localhost,127.0.0.1,landlord.plentywise.local,landlord.localhost')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean),
);

function requestHostname(req: Request): string {
  const trustProxy = (process.env.TRUST_PROXY ?? '').toLowerCase() === 'true';
  if (trustProxy) {
    const forwarded = req.headers['x-forwarded-host'];
    const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
    if (typeof raw === 'string' && raw.trim()) {
      return normalizeHostname(raw.split(',')[0] ?? raw);
    }
  }
  return normalizeHostname(req.headers.host);
}

@Injectable()
export class TenantHostMiddleware implements NestMiddleware {
  constructor(private readonly registry: LandlordRegistryService) {}

  async use(req: Request, res: Response, next: NextFunction) {
    const rawPath = (req.originalUrl ?? req.url ?? req.path ?? '').split('?')[0];
    const isHealth = rawPath.includes('/health');
    const isPlatform = rawPath.includes('/platform');
    const isWebhook = rawPath.includes('/webhooks/');
    const isPublicMedia = rawPath.includes('/media/public/');
    const isTenantApi = rawPath.includes('/tenant');
    const isFamilyApi = rawPath.includes('/family');

    if (isHealth || isPlatform || isWebhook || isPublicMedia) {
      return requestTenantStorage.run(null, () => next());
    }

    try {
      const requestHost = requestHostname(req);
      const overrideHeader = req.headers['x-plentywise-tenant-host'];
      const override =
        typeof overrideHeader === 'string' && overrideHeader.trim()
          ? normalizeHostname(overrideHeader)
          : null;
      const onPlatformHost = PLATFORM_HOSTS.has(requestHost);

      if (isTenantApi || isFamilyApi) {
        const resolveHost = onPlatformHost ? override : requestHost;
        if (!resolveHost) {
          res.status(400).json({
            statusCode: 400,
            error: 'Bad Request',
            message: 'X-Plentywise-Tenant-Host is required when calling tenant APIs from a platform host',
          });
          return;
        }
        const tenant = await this.registry.resolveByHostname(resolveHost);
        return requestTenantStorage.run(tenant, () => next());
      }

      if (onPlatformHost) {
        return requestTenantStorage.run(null, () => next());
      }

      const tenant = await this.registry.resolveByHostname(requestHost);
      return requestTenantStorage.run(tenant, () => next());
    } catch (error) {
      if (error instanceof TenantResolutionError) {
        res.status(403).json({
          statusCode: 403,
          error: 'Forbidden',
          message: error.message,
          code: error.code,
        });
        return;
      }
      next(error);
    }
  }
}
