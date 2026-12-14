import { PermissionKeys, type GrantTuple } from '@plentywise/authz';
import { OfflineSyncService } from './offline-sync.service';

describe('OfflineSyncService attendance apply (INV-10)', () => {
  it('applies attendance through OperationsService with geofence path', async () => {
    const recordAttendance = jest.fn().mockResolvedValue({
      id: 'att-1',
      withinGeofence: true,
    });
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const entitlements = { assertModuleEnabled: jest.fn().mockResolvedValue(undefined) };
    const ds = {
      query: jest
        .fn()
        .mockResolvedValueOnce([]) // existing client record
        .mockResolvedValueOnce([
          {
            id: 'batch-1',
            status: 'processed',
            accepted_count: 1,
            rejected_count: 0,
            processed_at: new Date(),
          },
        ]),
    };
    const tenantRuntime = { getDataSource: jest.fn().mockResolvedValue(ds) };
    const service = new OfflineSyncService(
      tenantRuntime as never,
      entitlements as never,
      audit as never,
      { recordAttendance } as never,
    );

    const grants: GrantTuple[] = [
      {
        permission: PermissionKeys.ATTENDANCE_STUDENTS_RECORD,
        scopeType: 'branch',
        scopeId: '11111111-1111-4111-8111-111111111111',
      },
      { permission: PermissionKeys.OFFLINE_SYNC, scopeType: 'institution', scopeId: null },
    ];

    const result = await service.sync('tenant-1', 'staff-1', grants, {
      deviceId: 'device-1',
      records: [
        {
          type: 'attendance',
          clientRecordId: 'offline-1',
          payload: {
            branchId: '11111111-1111-4111-8111-111111111111',
            subjectType: 'student',
            subjectId: '22222222-2222-4222-8222-222222222222',
            eventType: 'check_in',
            latitude: 12.17,
            longitude: 6.66,
          },
        },
      ],
    });

    expect(recordAttendance).toHaveBeenCalled();
    expect(result.acceptedCount).toBe(1);
    expect(result.rejectedCount).toBe(0);
    expect(result.accepted[0]).toMatchObject({
      status: 'applied',
      attendanceId: 'att-1',
    });
  });

  it('rejects finance payloads offline', async () => {
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const entitlements = { assertModuleEnabled: jest.fn().mockResolvedValue(undefined) };
    const ds = {
      query: jest.fn().mockResolvedValue([
        {
          id: 'batch-2',
          status: 'processed',
          accepted_count: 0,
          rejected_count: 1,
          processed_at: new Date(),
        },
      ]),
    };
    const service = new OfflineSyncService(
      { getDataSource: jest.fn().mockResolvedValue(ds) } as never,
      entitlements as never,
      audit as never,
      { recordAttendance: jest.fn() } as never,
    );

    const grants: GrantTuple[] = [
      { permission: PermissionKeys.OFFLINE_SYNC, scopeType: 'institution', scopeId: null },
    ];

    const result = await service.sync('tenant-1', 'staff-1', grants, {
      deviceId: 'device-1',
      records: [
        {
          type: 'note',
          payload: { invoiceId: '33333333-3333-4333-8333-333333333333', amountMinor: 1000 },
        },
      ],
    });

    expect(result.rejected[0]).toMatchObject({
      reason: 'irreversible_finance_offline_forbidden',
    });
  });
});
