export function webAuthnRpName(): string {
  return process.env.WEBAUTHN_RP_NAME?.trim() || 'Plentywise';
}

export function webAuthnRpId(): string {
  return process.env.WEBAUTHN_RP_ID?.trim() || 'localhost';
}

export function webAuthnOrigins(): string[] {
  const raw =
    process.env.WEBAUTHN_ORIGINS?.trim() ||
    process.env.CORS_ORIGINS?.trim() ||
    'http://localhost:4300,http://localhost:4301,http://localhost:4302';
  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function resolveWebAuthnOrigin(requestOrigin?: string | string[]): string {
  const allowed = webAuthnOrigins();
  const origin = Array.isArray(requestOrigin) ? requestOrigin[0] : requestOrigin;
  if (origin && allowed.includes(origin)) {
    return origin;
  }
  if (!allowed.length) {
    throw new Error('WEBAUTHN_ORIGINS / CORS_ORIGINS must include at least one origin');
  }
  return allowed[0];
}
