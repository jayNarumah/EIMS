import { ForbiddenException } from '@nestjs/common';
import { PermissionKeys, type GrantTuple } from '@plentywise/authz';
import { OperationsService } from './operations.service';

describe('OperationsService geofence (INV-08)', () => {
  const entitlements = { assertModuleEnabled: jest.fn().mockResolvedValue(undefined) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const branchId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const grants: GrantTuple[] = [
    {
      permission: PermissionKeys.ATTENDANCE_STUDENTS_RECORD,
      scopeType: 'branch',
      scopeId: branchId,
    },
  ];

  it('rejects attendance outside active geofence when enabled', async () => {
    const query = jest
      .fn()
      // geofence setting enabled
      .mockResolvedValueOnce([{ value_json: true }])
      // zones around Abuja (9.05, 7.49)
      .mockResolvedValueOnce([
        { latitude: '9.0579000', longitude: '7.4951000', radius_meters: 100 },
      ]);
    const tenantRuntime = { getDataSource: jest.fn().mockResolvedValue({ query }) };
    const service = new OperationsService(
      tenantRuntime as never,
      entitlements as never,
      audit as never,
    );

    await expect(
      service.recordAttendance('t1', 'actor', grants, {
        branchId,
        subjectType: 'student',
        subjectId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
        eventType: 'check_in',
        latitude: 0,
        longitude: 0,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows attendance when geofencing is disabled', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([{ value_json: false }])
      .mockResolvedValueOnce([
        {
          id: 'evt-1',
          branch_id: branchId,
          subject_type: 'student',
          subject_id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
          event_type: 'check_in',
          occurred_at: new Date(),
          within_geofence: null,
        },
      ]);
    const tenantRuntime = { getDataSource: jest.fn().mockResolvedValue({ query }) };
    const service = new OperationsService(
      tenantRuntime as never,
      entitlements as never,
      audit as never,
    );

    const result = await service.recordAttendance('t1', 'actor', grants, {
      branchId,
      subjectType: 'student',
      subjectId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
      eventType: 'check_in',
    });
    expect(result.withinGeofence).toBeNull();
  });
});
