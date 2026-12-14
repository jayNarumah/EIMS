import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import { z } from 'zod';
import { RequireAnyPermission, RequirePermission } from '../auth/permissions.decorator';
import { getRequestTenant } from '../tenancy/request-tenant.context';
import { CurrentStaff } from '../tenant-auth/current-staff.decorator';
import { StaffAuthGuard } from '../tenant-auth/staff-auth.guard';
import { StaffPermissionsGuard } from '../tenant-auth/staff-permissions.guard';
import type { StaffActor } from '../tenant-auth/staff-auth.service';
import { DocumentsService } from './documents.service';

const CreateLetterSchema = z.object({
  branchId: z.string().uuid().optional(),
  letterType: z.string().min(2).max(64).optional(),
  subject: z.string().min(2).max(255),
  bodyText: z.string().min(2).max(20000),
  recipientName: z.string().min(2).max(255).optional(),
  recipientRef: z.string().min(1).max(128).optional(),
  status: z.enum(['draft', 'issued']).optional(),
});

const PreviewSchema = z.object({
  kind: z.enum(['letter', 'receipt', 'invoice']),
  title: z.string().max(255).optional(),
  body: z.string().max(5000).optional(),
  amountMinor: z.number().int().nonnegative().optional(),
  documents: z
    .object({
      letterHeader: z.string().max(2000).optional(),
      letterFooter: z.string().max(1000).optional(),
      receiptTitle: z.string().max(255).optional(),
      invoiceTitle: z.string().max(255).optional(),
      showQrOnLetters: z.boolean().optional(),
      showQrOnReceipts: z.boolean().optional(),
      showQrOnInvoices: z.boolean().optional(),
    })
    .optional(),
  schoolName: z.string().max(255).optional(),
  themePrimary: z.string().max(32).optional(),
});

@Controller('tenant/documents')
@UseGuards(StaffAuthGuard, StaffPermissionsGuard)
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get('letters')
  @RequirePermission(PermissionKeys.DOCUMENTS_LETTERS_VIEW)
  listLetters(@CurrentStaff() actor: StaffActor, @Query('branchId') branchId?: string) {
    return this.documents.listLetters(getRequestTenant()!.tenantId, actor.grants, branchId);
  }

  @Post('letters')
  @RequirePermission(PermissionKeys.DOCUMENTS_LETTERS_MANAGE)
  createLetter(@CurrentStaff() actor: StaffActor, @Body() body: unknown) {
    const input = CreateLetterSchema.parse(body);
    return this.documents.createLetter(
      getRequestTenant()!.tenantId,
      actor.id,
      actor.grants,
      input,
    );
  }

  @Get('letters/:id')
  @RequirePermission(PermissionKeys.DOCUMENTS_LETTERS_VIEW)
  getLetter(@Param('id') id: string) {
    return this.documents.getLetter(getRequestTenant()!.tenantId, id);
  }

  @Post('preview')
  @RequireAnyPermission(
    PermissionKeys.SETTINGS_VALUES_VIEW,
    PermissionKeys.SETTINGS_VALUES_UPDATE,
    PermissionKeys.DOCUMENTS_LETTERS_VIEW,
    PermissionKeys.DOCUMENTS_LETTERS_MANAGE,
  )
  preview(@Body() body: unknown) {
    const input = PreviewSchema.parse(body);
    return this.documents.previewDocument(getRequestTenant()!.tenantId, input.kind, {
      title: input.title,
      body: input.body,
      amountMinor: input.amountMinor,
      documents: input.documents,
      schoolName: input.schoolName,
      themePrimary: input.themePrimary,
    });
  }
}
