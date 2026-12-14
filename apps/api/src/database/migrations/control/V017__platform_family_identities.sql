-- FAM-04: platform identity for multi-school parents (INV-01: login still per-tenant host).
CREATE TABLE IF NOT EXISTS platform_family_identities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) NOT NULL,
  display_name VARCHAR(255),
  password_hash VARCHAR(255),
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT platform_family_identities_email_uq UNIQUE (email),
  CONSTRAINT platform_family_identities_status_chk CHECK (status IN ('active', 'suspended'))
);

CREATE TABLE IF NOT EXISTS platform_family_tenant_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  platform_family_identity_id UUID NOT NULL REFERENCES platform_family_identities (id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  family_user_id UUID,
  status VARCHAR(32) NOT NULL DEFAULT 'pending',
  linked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT platform_family_tenant_links_uq UNIQUE (platform_family_identity_id, tenant_id),
  CONSTRAINT platform_family_tenant_links_status_chk CHECK (status IN ('pending', 'linked', 'revoked'))
);