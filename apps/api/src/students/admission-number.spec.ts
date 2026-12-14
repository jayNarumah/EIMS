import assert from 'node:assert/strict';
import {
  buildSequenceScopeKey,
  expandAdmissionNumberPattern,
  parseAdmissionSequenceScope,
  sanitizeTokenPart,
} from './admission-number';

describe('admission-number', () => {
  it('expands year/prefix/sequence tokens with padding', () => {
    const value = expandAdmissionNumberPattern('{PREFIX}/{YYYY}/{SEQ:4}', {
      now: new Date('2026-03-15T12:00:00Z'),
      prefix: 'MPSG',
      branchCode: 'gusau-main',
      branchName: 'Gusau Main',
      branchId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
      sessionCode: '2025/2026',
      sequence: 7,
    });
    assert.equal(value, 'MPSG/2026/0007');
  });

  it('supports branch and session tokens', () => {
    const value = expandAdmissionNumberPattern('{BRANCH}-{SESSION}-{SEQ:3}', {
      now: new Date('2026-01-01T00:00:00Z'),
      prefix: 'STU',
      branchCode: 'kaura-namoda',
      branchName: 'Kaura Namoda',
      branchId: '11111111-2222-3333-4444-555555555555',
      sessionCode: '2025/2026',
      sequence: 12,
    });
    assert.equal(value, 'KAURANAMODA-20252026-012');
  });

  it('appends sequence when pattern has no unique token', () => {
    const value = expandAdmissionNumberPattern('{PREFIX}-{YY}', {
      now: new Date('2026-08-01T00:00:00Z'),
      prefix: 'ABC',
      branchCode: 'main',
      branchName: 'Main',
      branchId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
      sessionCode: '',
      sequence: 3,
    });
    assert.equal(value, 'ABC-26/0003');
  });

  it('builds sequence scope keys', () => {
    assert.equal(buildSequenceScopeKey('tenant', { branchId: 'b1', year: 2026, sessionCode: 's' }), 'tenant');
    assert.equal(
      buildSequenceScopeKey('branch_year', { branchId: 'b1', year: 2026, sessionCode: 's' }),
      'branch:b1:year:2026',
    );
    assert.equal(
      buildSequenceScopeKey('session', { branchId: 'b1', year: 2026, sessionCode: '2025/2026' }),
      'session:20252026',
    );
  });

  it('parses known scopes and sanitizes parts', () => {
    assert.equal(parseAdmissionSequenceScope('branch_session'), 'branch_session');
    assert.equal(parseAdmissionSequenceScope('nope'), 'year');
    assert.equal(sanitizeTokenPart('Gusau Main!'), 'GUSAUMAIN');
  });
});
