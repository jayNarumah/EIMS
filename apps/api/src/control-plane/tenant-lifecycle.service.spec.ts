import { BadRequestException, NotFoundException } from '@nestjs/common';
import { TenantLifecycleService } from './tenant-lifecycle.service';

describe('TenantLifecycleService', () => {
  const query = jest.fn();
  const getTenant = jest.fn();
  const audit = { record: jest.fn() };
  const service = new TenantLifecycleService(
    { getDataSource: async () => ({ query }) } as never,
    { getTenant } as never,
    audit as never,
  );

  beforeEach(() => {
    query.mockReset();
    getTenant.mockReset();
    audit.record.mockReset();
  });

  it('suspends an active tenant', async () => {
    query
      .mockResolvedValueOnce([{ id: 't1', status: 'active' }])
      .mockResolvedValueOnce([]);
    getTenant.mockResolvedValue({ id: 't1', status: 'suspended' });

    const result = await service.transition('t1', 'suspend', 'actor-1', 'maintenance');
    expect(result.status).toBe('suspended');
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'platform.tenants.suspend', actorId: 'actor-1' }),
    );
  });

  it('rejects invalid transitions', async () => {
    query.mockResolvedValueOnce([{ id: 't1', status: 'active' }]);
    await expect(service.transition('t1', 'archive', 'actor-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rejects missing tenants', async () => {
    query.mockResolvedValueOnce([]);
    await expect(service.transition('missing', 'suspend', 'actor-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
