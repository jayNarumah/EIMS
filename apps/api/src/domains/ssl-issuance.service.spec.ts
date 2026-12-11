import { BadRequestException, NotFoundException } from '@nestjs/common';
import { SslIssuanceService } from './ssl-issuance.service';

describe('SslIssuanceService', () => {
  const audit = { record: jest.fn() };
  const query = jest.fn();
  const controlDb = {
    getDataSource: jest.fn(async () => ({ query })),
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects unknown domains', async () => {
    query.mockResolvedValueOnce([]);
    const service = new SslIssuanceService(controlDb as never, audit as never);
    await expect(service.issue('tenant', 'domain', 'actor')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('requires verified custom domains', async () => {
    query.mockResolvedValueOnce([
      {
        id: 'domain',
        hostname: 'portal.school.edu.ng',
        kind: 'custom',
        verified_at: null,
        ssl_status: 'none',
      },
    ]);
    const service = new SslIssuanceService(controlDb as never, audit as never);
    await expect(service.issue('tenant', 'domain', 'actor')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('refuses SSL issuance on platform subdomains', async () => {
    query.mockResolvedValueOnce([
      {
        id: 'domain',
        hostname: 'acme.school.plentywise.local',
        kind: 'subdomain',
        verified_at: new Date().toISOString(),
        ssl_status: 'none',
      },
    ]);
    const service = new SslIssuanceService(controlDb as never, audit as never);
    await expect(service.issue('tenant', 'domain', 'actor')).rejects.toThrow(
      /shared platform TLS/i,
    );
  });
});
