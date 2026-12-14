/**
 * AUTH-E2E: Nest HTTP surface for platform auth login + MFA challenge.
 * Uses in-memory Nest module + mocked PlatformAuthService (no live DB).
 */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { ZodExceptionFilter } from '../common/zod-exception.filter';
import { AuthController } from './auth.controller';
import { PlatformAuthService } from './platform-auth.service';
import { PlatformPasskeyService } from './platform-passkey.service';

describe('AUTH-E2E HTTP (platform auth)', () => {
  let app: INestApplication;
  const auth = {
    login: jest.fn(),
    verifyMfa: jest.fn(),
    me: jest.fn(),
    logout: jest.fn(),
  };
  const passkeys = {
    beginRegistration: jest.fn(),
    finishRegistration: jest.fn(),
    beginAuthentication: jest.fn(),
    finishAuthentication: jest.fn(),
    list: jest.fn(),
    remove: jest.fn(),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: PlatformAuthService, useValue: auth },
        { provide: PlatformPasskeyService, useValue: passkeys },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new ZodExceptionFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => jest.clearAllMocks());

  it('POST /platform/auth/login returns MFA challenge payload', async () => {
    auth.login.mockResolvedValue({ mfaRequired: true, mfaToken: 'tok_abc' });
    const res = await request(app.getHttpServer())
      .post('/api/v1/platform/auth/login')
      .send({ email: 'owner@pw.local', password: 'secret-password' })
      .expect(201);
    expect(res.body.mfaRequired).toBe(true);
    expect(res.body.mfaToken).toBe('tok_abc');
    expect(auth.login).toHaveBeenCalled();
  });

  it('POST /platform/auth/login rejects invalid body', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/platform/auth/login')
      .send({ email: 'not-an-email' })
      .expect(400);
    expect(auth.login).not.toHaveBeenCalled();
  });

  it('POST /platform/auth/mfa/verify issues a session', async () => {
    auth.verifyMfa.mockResolvedValue({
      accessToken: 'session',
      expiresAt: new Date().toISOString(),
      user: { id: 'u1', email: 'owner@pw.local', displayName: 'Owner' },
    });
    const res = await request(app.getHttpServer())
      .post('/api/v1/platform/auth/mfa/verify')
      .send({ mfaToken: 'mfa_token_challenge_abc', code: '123456' })
      .expect(201);
    expect(res.body.accessToken).toBe('session');
  });
});
