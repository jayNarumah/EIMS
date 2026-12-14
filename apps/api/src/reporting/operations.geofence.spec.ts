import { ForbiddenException } from '@nestjs/common';
import { PermissionKeys, type GrantTuple } from '@plentywise/authz';
import { OperationsService } from './operations.service';

jest.mock('./payslip-pdf', () => ({
  payslipToPdf: jest.fn().mockResolvedValue(Buffer.from('pdf')),
}));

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
      {} as never,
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

  it('rejects proxy staff attendance; self-sign must be used', async () => {
    const tenantRuntime = { getDataSource: jest.fn() };
    const service = new OperationsService(
      tenantRuntime as never,
      entitlements as never,
      audit as never,
      {} as never,
    );

    await expect(
      service.recordAttendance('t1', 'actor', grants, {
        branchId,
        subjectType: 'staff',
        subjectId: 'cccccccc-cccc-cccc-cccc-cccccccccccc',
        eventType: 'check_in',
        latitude: 9.05,
        longitude: 7.49,
      }),
    ).rejects.toThrow(/self check-in/);
    expect(tenantRuntime.getDataSource).not.toHaveBeenCalled();
  });

  it('records self check-in with live coordinates for the actor', async () => {
    const actorId = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
    const selfGrants: GrantTuple[] = [
      {
        permission: PermissionKeys.ATTENDANCE_SELF_CHECKIN,
        scopeType: 'branch',
        scopeId: branchId,
      },
    ];
    const query = jest
      .fn()
      .mockResolvedValueOnce([{ value_json: false }])
      .mockResolvedValueOnce([
        {
          id: 'evt-self',
          branch_id: branchId,
          subject_type: 'staff',
          subject_id: actorId,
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
      {} as never,
    );

    const result = await service.recordSelfAttendance('t1', actorId, selfGrants, 'check_in', {
      branchId,
      latitude: 9.0579,
      longitude: 7.4951,
      accuracyMeters: 12,
    });
    expect(result.subjectType).toBe('staff');
    expect(result.subjectId).toBe(actorId);
    expect(audit.record).toHaveBeenCalled();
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
      {} as never,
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
