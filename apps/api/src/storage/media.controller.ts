import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Header,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { PermissionKeys } from '@plentywise/authz';
import type { Request, Response } from 'express';
import { memoryStorage } from 'multer';
import { RequirePermission } from '../auth/permissions.decorator';
import { getRequestTenant } from '../tenancy/request-tenant.context';
import { StaffAuthGuard } from '../tenant-auth/staff-auth.guard';
import { StaffPermissionsGuard } from '../tenant-auth/staff-permissions.guard';
import { buildSignedMediaUrl, verifyMediaSignature } from './media-sign';
import { ObjectStorageService } from './object-storage.service';

const IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
]);

const MAX_BYTES = 2 * 1024 * 1024;

@Controller()
export class MediaController {
  constructor(private readonly storage: ObjectStorageService) {}

  @Post('tenant/media/upload')
  @UseGuards(StaffAuthGuard, StaffPermissionsGuard)
  @RequirePermission(PermissionKeys.SETTINGS_VALUES_UPDATE)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_BYTES },
    }),
  )
  async upload(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() req: Request,
  ) {
    if (!file?.buffer?.length) {
      throw new BadRequestException('Choose an image file to upload');
    }
    const contentType = (file.mimetype || '').toLowerCase();
    if (!IMAGE_TYPES.has(contentType)) {
      throw new BadRequestException('Only PNG, JPEG, WebP, GIF, or SVG images are allowed');
    }
    const tenant = getRequestTenant()!;
    const purpose = String(req.query['purpose'] ?? 'branding').replace(/[^\w\-]+/g, '_').slice(0, 40);
    const stored = await this.storage.putObject({
      tenantId: tenant.tenantId,
      prefix: purpose || 'branding',
      body: file.buffer,
      contentType,
      filename: file.originalname || 'logo.png',
    });
    const publicBase = (
      process.env.PUBLIC_API_BASE ??
      `${req.protocol}://${req.get('host')}/api/v1`
    ).replace(/\/$/, '');
    return {
      key: stored.key,
      storage: stored.storage,
      contentType,
      url: buildSignedMediaUrl(publicBase, stored.key),
    };
  }

  /** SEC-B18: public branding assets require a signed URL outside development. */
  @Get('media/public/:tenantId/:prefix/:filename')
  @Header('Cache-Control', 'public, max-age=86400')
  async serve(
    @Param('tenantId') tenantId: string,
    @Param('prefix') prefix: string,
    @Param('filename') filename: string,
    @Query('exp') exp: string | undefined,
    @Query('sig') sig: string | undefined,
    @Res() res: Response,
  ) {
    const key = `${tenantId}/${prefix}/${filename}`;
    if (!verifyMediaSignature(key, exp, sig)) {
      throw new ForbiddenException('Media signature missing or expired');
    }
    try {
      const object = await this.storage.getObject(key);
      res.setHeader('Content-Type', object.contentType);
      res.setHeader('Content-Length', String(object.body.length));
      res.send(object.body);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new NotFoundException('Media not found');
    }
  }
}
