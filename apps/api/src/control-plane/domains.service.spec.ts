import { DomainsService } from './domains.service';

describe('DomainsService local verification', () => {
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const query = jest.fn();
  const controlDb = {
    getDataSource: jest.fn().mockResolvedValue({ query }),
  };
  const service = new DomainsService(controlDb as never, audit as never);

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.DOMAIN_VERIFY_ALLOW_LOCAL = 'true';
  });

  it('verifies .local hostnames when a challenge token is present', async () => {
    query
      .mockResolvedValueOnce([{ id: 'tenant-1' }]) // assertTenant
      .mockResolvedValueOnce([
        {
          id: 'domain-1',
          hostname: 'demo.school.plentywise.local',
          is_primary: false,
          verified_at: null,
          verification_token: 'abcdefghijklmnopqrstuvwxyz012345',
          verification_method: 'dns_txt',
          last_checked_at: null,
        },
      ])
      .mockResolvedValueOnce([]) // last_checked_at
      .mockResolvedValueOnce([]) // mark verified
      .mockResolvedValueOnce([
        {
          id: 'domain-1',
          hostname: 'demo.school.plentywise.local',
          is_primary: false,
          verified_at: new Date('2026-01-01T00:00:00.000Z'),
          verification_token: 'abcdefghijklmnopqrstuvwxyz012345',
          verification_method: 'dns_txt',
          last_checked_at: new Date('2026-01-01T00:00:00.000Z'),
        },
      ]);

    const result = await service.verify('tenant-1', 'actor-1', 'domain-1');
    expect(result.verifiedAt).toBeTruthy();
    expect(audit.record).toHaveBeenCalled();
  });
});
