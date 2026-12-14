import assert from 'node:assert/strict';
import { ForbiddenException } from '@nestjs/common';
import { PermissionKeys, type GrantTuple } from '@plentywise/authz';
import { AcademicService } from './academic.service';

describe('AcademicService branch isolation', () => {
  const entitlements = {
    assertModuleEnabled: jest.fn().mockResolvedValue(undefined),
  };
  const tenantRuntime = {
    getDataSource: jest.fn(),
  };
  const audit = {
    record: jest.fn().mockResolvedValue(undefined),
  };

  const service = new AcademicService(tenantRuntime as never, entitlements as never, audit as never);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('denies createClass when grants are scoped to another branch', async () => {
    const grants: GrantTuple[] = [
      {
        permission: PermissionKeys.ACADEMICS_CLASSES_MANAGE,
        scopeType: 'branch',
        scopeId: '11111111-1111-1111-1111-111111111111',
      },
    ];

    await expect(
      service.createClass('tenant-1', grants, {
        branchId: '22222222-2222-2222-2222-222222222222',
        sectionId: '33333333-3333-3333-3333-333333333333',
        sessionId: '44444444-4444-4444-4444-444444444444',
        code: 'p1-a',
        name: 'Primary 1A',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(tenantRuntime.getDataSource).not.toHaveBeenCalled();
  });

  it('filters listClasses to granted branch ids', async () => {
    const grants: GrantTuple[] = [
      {
        permission: PermissionKeys.ACADEMICS_CLASSES_VIEW,
        scopeType: 'branch',
        scopeId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      },
    ];
    const query = jest.fn().mockResolvedValue([
      {
        id: 'cccccccc-cccc-cccc-cccc-cccccccccccc',
        branch_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        section_id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
        class_group_id: null,
        session_id: 'dddddddd-dddd-dddd-dddd-dddddddddddd',
        code: 'p1-a',
        name: 'Primary 1A',
        capacity: null,
        status: 'active',
        created_at: new Date('2026-01-01T00:00:00.000Z'),
      },
    ]);
    tenantRuntime.getDataSource.mockResolvedValue({ query });

    const rows = await service.listClasses('tenant-1', grants);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].branchId, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
    expect(query).toHaveBeenCalled();
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('branch_id = ANY');
    expect(params[0]).toEqual(['aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa']);
  });

  it('updates section name, sort order and status', async () => {
    const query = jest.fn().mockResolvedValue([
      {
        id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        code: 'nursery',
        name: 'Nursery',
        sort_order: 15,
        status: 'inactive',
        created_at: new Date('2026-01-01T00:00:00.000Z'),
      },
    ]);
    tenantRuntime.getDataSource.mockResolvedValue({ query });

    const row = await service.updateSection('tenant-1', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', {
      name: 'Nursery',
      sortOrder: 15,
      status: 'inactive',
    });

    assert.equal(row.code, 'nursery');
    assert.equal(row.sortOrder, 15);
    assert.equal(row.status, 'inactive');
    expect(query).toHaveBeenCalled();
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('UPDATE academic_sections');
    expect(params).toEqual(['aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Nursery', 15, 'inactive']);
  });

  it('returns empty list when actor has no branch access', async () => {
    const grants: GrantTuple[] = [
      {
        permission: PermissionKeys.ACADEMICS_STRUCTURE_VIEW,
        scopeType: 'institution',
        scopeId: null,
      },
    ];
    const rows = await service.listClasses('tenant-1', grants);
    assert.deepEqual(rows, []);
    expect(tenantRuntime.getDataSource).not.toHaveBeenCalled();
  });
});
