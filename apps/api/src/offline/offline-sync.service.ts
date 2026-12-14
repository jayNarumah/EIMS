import { ForbiddenException, Injectable } from '@nestjs/common';
import {
  PermissionKeys,
  hasPermissionGrant,
  type GrantTuple,
} from '@plentywise/authz';
import {
  RecordAttendanceEventRequestSchema,
  type OfflineSyncRequest,
} from '@plentywise/contracts';
import { TenantAuditService } from '../audit/tenant-audit.service';
import { EntitlementService } from '../entitlements/entitlement.service';
import { OperationsService } from '../reporting/operations.service';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';

/**
 * INV-10: re-validate authz and business rules; reject irreversible finance offline.
 * INV-08: attendance applies through the same geofence path as online recording.
 */
@Injectable()
export class OfflineSyncService {
  constructor(
    private readonly tenantRuntime: TenantRuntimeService,
    private readonly entitlements: EntitlementService,
    private readonly audit: TenantAuditService,
    private readonly operations: OperationsService,
  ) {}

  async sync(
    tenantId: string,
    actorId: string,
    grants: GrantTuple[],
    input: OfflineSyncRequest,
  ) {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.offline');
    if (!hasPermissionGrant(grants, PermissionKeys.OFFLINE_SYNC)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    const accepted: Array<Record<string, unknown>> = [];
    const rejected: Array<Record<string, unknown>> = [];

    for (const record of input.records) {
      const payload = record.payload ?? {};
      if (
        'amountMinor' in payload ||
        'invoiceId' in payload ||
        'payment' in payload ||
        'payroll' in payload
      ) {
        rejected.push({
          clientRecordId: record.clientRecordId ?? null,
          type: record.type,
          reason: 'irreversible_finance_offline_forbidden',
        });
        continue;
      }

      if (record.type === 'attendance') {
        if (!hasPermissionGrant(grants, PermissionKeys.ATTENDANCE_STUDENTS_RECORD)) {
          rejected.push({
            clientRecordId: record.clientRecordId ?? null,
            type: record.type,
            reason: 'missing_attendance_permission',
          });
          continue;
        }
        try {
          const parsed = RecordAttendanceEventRequestSchema.safeParse({
            branchId: payload.branchId,
            subjectType: payload.subjectType,
            subjectId: payload.subjectId,
            eventType: payload.eventType,
            occurredAt: payload.occurredAt,
            latitude:
              typeof payload.latitude === 'number'
                ? payload.latitude
                : payload.latitude != null
                  ? Number(payload.latitude)
                  : undefined,
            longitude:
              typeof payload.longitude === 'number'
                ? payload.longitude
                : payload.longitude != null
                  ? Number(payload.longitude)
                  : undefined,
          });
          if (!parsed.success) {
            rejected.push({
              clientRecordId: record.clientRecordId ?? null,
              type: record.type,
              reason: 'invalid_attendance_payload',
              details: parsed.error.flatten(),
            });
            continue;
          }

          if (record.clientRecordId) {
            const ds = await this.tenantRuntime.getDataSource(tenantId);
            const existing = await ds.query(
              `SELECT id FROM attendance_events WHERE client_record_id = $1 LIMIT 1`,
              [record.clientRecordId],
            );
            if (existing.length) {
              accepted.push({
                clientRecordId: record.clientRecordId,
                type: record.type,
                status: 'already_applied',
                attendanceId: existing[0].id,
              });
              continue;
            }
          }

          const saved = await this.operations.recordAttendance(
            tenantId,
            actorId,
            grants,
            parsed.data,
            record.clientRecordId ?? null,
          );
          accepted.push({
            clientRecordId: record.clientRecordId ?? null,
            type: record.type,
            status: 'applied',
            attendanceId: saved.id,
            withinGeofence: saved.withinGeofence,
          });
        } catch (error) {
          rejected.push({
            clientRecordId: record.clientRecordId ?? null,
            type: record.type,
            reason: error instanceof Error ? error.message : 'attendance_apply_failed',
          });
        }
        continue;
      }

      if (record.type === 'note') {
        accepted.push({
          clientRecordId: record.clientRecordId ?? null,
          type: record.type,
          status: 'accepted',
        });
        continue;
      }

      rejected.push({
        clientRecordId: record.clientRecordId ?? null,
        type: record.type,
        reason: 'unsupported_or_finance_blocked',
      });
    }

    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows = await ds.query(
      `
      INSERT INTO offline_sync_batches (
        device_id, submitted_by, payload_json, status, accepted_count, rejected_count,
        rejection_json, processed_at
      )
      VALUES ($1, $2, $3::jsonb, 'processed', $4, $5, $6::jsonb, NOW())
      RETURNING id, status, accepted_count, rejected_count, created_at, processed_at
      `,
      [
        input.deviceId,
        actorId,
        JSON.stringify(input.records),
        accepted.length,
        rejected.length,
        JSON.stringify(rejected),
      ],
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'offline.sync',
      resource: `offline:${rows[0].id}`,
      payload: { accepted: accepted.length, rejected: rejected.length },
    });
    return {
      batchId: rows[0].id,
      status: rows[0].status,
      acceptedCount: Number(rows[0].accepted_count),
      rejectedCount: Number(rows[0].rejected_count),
      accepted,
      rejected,
      processedAt: new Date(rows[0].processed_at).toISOString(),
    };
  }
}
