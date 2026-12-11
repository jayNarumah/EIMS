import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { isoBase64URL } from '@simplewebauthn/server/helpers';
import type { LoginResponse, PasskeyCredentialSummary } from '@plentywise/contracts';
import { ControlDataSourceService } from '../control-plane/control-data-source.service';
import {
  resolveWebAuthnOrigin,
  webAuthnOrigins,
  webAuthnRpId,
  webAuthnRpName,
} from '../common/webauthn.config';
import { PlatformAuthService } from './platform-auth.service';
import type { PlatformActor } from './request-user';

type ChallengeKind = 'registration' | 'authentication';

interface StoredChallenge {
  kind: ChallengeKind;
  userId?: string;
  expiresAt: number;
}

interface CredentialRow {
  id: string;
  user_id: string;
  credential_id: string;
  public_key: string;
  counter: string | number;
  device_type: string | null;
  backed_up: boolean;
  transports: string[] | null;
  nickname: string | null;
  created_at: Date;
  last_used_at: Date | null;
}

const CHALLENGE_TTL_MS = 5 * 60 * 1000;

@Injectable()
export class PlatformPasskeyService {
  private readonly challenges = new Map<string, StoredChallenge>();

  constructor(
    private readonly controlDb: ControlDataSourceService,
    private readonly auth: PlatformAuthService,
  ) {}

  async beginRegistration(actor: PlatformActor) {
    const existing = await this.listCredentialRows(actor.id);
    const userIdBytes = isoBase64URL.toBuffer(actor.id.replace(/-/g, ''));
    const options = await generateRegistrationOptions({
      rpName: webAuthnRpName(),
      rpID: webAuthnRpId(),
      userName: actor.email,
      userDisplayName: actor.displayName,
      userID: userIdBytes,
      attestationType: 'none',
      excludeCredentials: existing.map((row) => ({
        id: row.credential_id,
        transports: row.transports ?? undefined,
      })),
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'preferred',
      },
    });
    this.storeChallenge(options.challenge, {
      kind: 'registration',
      userId: actor.id,
      expiresAt: Date.now() + CHALLENGE_TTL_MS,
    });
    return options;
  }

  async finishRegistration(
    actor: PlatformActor,
    response: Record<string, unknown>,
    nickname: string | undefined,
    originHeader?: string,
  ) {
    const verification = await verifyRegistrationResponse({
      response: response as never,
      expectedChallenge: (challenge) => this.consumeChallenge(challenge, 'registration', actor.id),
      expectedOrigin: this.origins(originHeader),
      expectedRPID: webAuthnRpId(),
      requireUserVerification: false,
    });
    if (!verification.verified || !verification.registrationInfo) {
      throw new UnauthorizedException('Passkey registration failed');
    }

    const info = verification.registrationInfo;
    const ds = await this.controlDb.getDataSource();
    await ds.query(
      `
      INSERT INTO platform_webauthn_credentials (
        user_id, credential_id, public_key, counter, device_type, backed_up, transports, nickname
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      `,
      [
        actor.id,
        info.credential.id,
        isoBase64URL.fromBuffer(info.credential.publicKey),
        info.credential.counter,
        info.credentialDeviceType ?? null,
        Boolean(info.credentialBackedUp),
        info.credential.transports ?? [],
        nickname?.trim() || null,
      ],
    );
    return { ok: true as const };
  }

  async beginAuthentication(email?: string) {
    const ds = await this.controlDb.getDataSource();
    let allowCredentials: Array<{ id: string; transports?: string[] }> | undefined;
    if (email?.trim()) {
      const users: Array<{ id: string }> = await ds.query(
        `SELECT id FROM platform_users WHERE lower(email) = lower($1) AND status = 'active'`,
        [email.trim()],
      );
      if (!users[0]) {
        throw new UnauthorizedException('No passkey available for this account');
      }
      const rows = await this.listCredentialRows(users[0].id);
      if (!rows.length) {
        throw new UnauthorizedException('No passkey registered for this account');
      }
      allowCredentials = rows.map((row) => ({
        id: row.credential_id,
        transports: row.transports ?? undefined,
      }));
    }

    const options = await generateAuthenticationOptions({
      rpID: webAuthnRpId(),
      allowCredentials,
      userVerification: 'preferred',
    });
    this.storeChallenge(options.challenge, {
      kind: 'authentication',
      expiresAt: Date.now() + CHALLENGE_TTL_MS,
    });
    return options;
  }

  async finishAuthentication(
    response: Record<string, unknown>,
    meta?: { ip?: string; userAgent?: string; origin?: string },
  ): Promise<LoginResponse> {
    const credentialId = String((response as { id?: string }).id ?? '');
    if (!credentialId) {
      throw new BadRequestException('Passkey response missing credential id');
    }

    const ds = await this.controlDb.getDataSource();
    const rows: Array<CredentialRow & { user_status: string }> = await ds.query(
      `
      SELECT c.id, c.user_id, c.credential_id, c.public_key, c.counter, c.device_type, c.backed_up,
             c.transports, c.nickname, c.created_at, c.last_used_at, u.status AS user_status
      FROM platform_webauthn_credentials c
      INNER JOIN platform_users u ON u.id = c.user_id
      WHERE c.credential_id = $1
      `,
      [credentialId],
    );
    const row = rows[0];
    if (!row || row.user_status !== 'active') {
      throw new UnauthorizedException('Unknown passkey');
    }

    const verification = await verifyAuthenticationResponse({
      response: response as never,
      expectedChallenge: (challenge) => this.consumeChallenge(challenge, 'authentication'),
      expectedOrigin: this.origins(meta?.origin),
      expectedRPID: webAuthnRpId(),
      credential: {
        id: row.credential_id,
        publicKey: isoBase64URL.toBuffer(row.public_key),
        counter: Number(row.counter),
        transports: row.transports ?? undefined,
      },
      requireUserVerification: false,
    });
    if (!verification.verified) {
      throw new UnauthorizedException('Passkey authentication failed');
    }

    await ds.query(
      `
      UPDATE platform_webauthn_credentials
      SET counter = $2, last_used_at = NOW()
      WHERE id = $1
      `,
      [row.id, verification.authenticationInfo.newCounter],
    );

    return this.auth.createSessionForUser(row.user_id, meta);
  }

  async list(actor: PlatformActor): Promise<PasskeyCredentialSummary[]> {
    const rows = await this.listCredentialRows(actor.id);
    return rows.map((row) => ({
      id: row.id,
      nickname: row.nickname,
      deviceType: row.device_type,
      backedUp: row.backed_up,
      createdAt: new Date(row.created_at).toISOString(),
      lastUsedAt: row.last_used_at ? new Date(row.last_used_at).toISOString() : null,
    }));
  }

  async remove(actor: PlatformActor, credentialId: string) {
    const ds = await this.controlDb.getDataSource();
    const result: Array<{ id: string }> = await ds.query(
      `
      DELETE FROM platform_webauthn_credentials
      WHERE id = $1 AND user_id = $2
      RETURNING id
      `,
      [credentialId, actor.id],
    );
    if (!result[0]) {
      throw new BadRequestException('Passkey not found');
    }
    return { ok: true as const };
  }

  private async listCredentialRows(userId: string): Promise<CredentialRow[]> {
    const ds = await this.controlDb.getDataSource();
    return ds.query(
      `
      SELECT id, user_id, credential_id, public_key, counter, device_type, backed_up,
             transports, nickname, created_at, last_used_at
      FROM platform_webauthn_credentials
      WHERE user_id = $1
      ORDER BY created_at DESC
      `,
      [userId],
    );
  }

  private origins(requestOrigin?: string) {
    const allowed = webAuthnOrigins();
    if (requestOrigin && allowed.includes(requestOrigin)) {
      return allowed;
    }
    // Always accept the configured allow-list (handles portal port variance).
    return allowed.length ? allowed : resolveWebAuthnOrigin(requestOrigin);
  }

  private storeChallenge(challenge: string, value: StoredChallenge) {
    this.pruneChallenges();
    this.challenges.set(challenge, value);
  }

  private consumeChallenge(challenge: string, kind: ChallengeKind, userId?: string): boolean {
    this.pruneChallenges();
    const stored = this.challenges.get(challenge);
    if (!stored || stored.kind !== kind) {
      return false;
    }
    if (userId && stored.userId !== userId) {
      return false;
    }
    this.challenges.delete(challenge);
    return true;
  }

  private pruneChallenges() {
    const now = Date.now();
    for (const [challenge, value] of this.challenges.entries()) {
      if (value.expiresAt <= now) {
        this.challenges.delete(challenge);
      }
    }
  }
}
