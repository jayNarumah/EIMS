import { buildSignedMediaUrl, mediaKeyFromUrl, signMediaKey, verifyMediaSignature } from './media-sign';

describe('media signing (SEC-B18)', () => {
  const previous = {
    nodeEnv: process.env.NODE_ENV,
    mediaKey: process.env.MEDIA_SIGNING_KEY,
    storeKey: process.env.SECRET_STORE_KEY,
  };

  afterEach(() => {
    process.env.NODE_ENV = previous.nodeEnv;
    if (previous.mediaKey === undefined) delete process.env.MEDIA_SIGNING_KEY;
    else process.env.MEDIA_SIGNING_KEY = previous.mediaKey;
    if (previous.storeKey === undefined) delete process.env.SECRET_STORE_KEY;
    else process.env.SECRET_STORE_KEY = previous.storeKey;
  });

  it('accepts a freshly signed URL', () => {
    process.env.NODE_ENV = 'test';
    process.env.MEDIA_SIGNING_KEY = 'unit-test-media-key';
    const url = buildSignedMediaUrl('http://localhost/api/v1', 'tid/branding/logo.png');
    const key = mediaKeyFromUrl(url)!;
    const params = new URL(url).searchParams;
    expect(verifyMediaSignature(key, params.get('exp') ?? undefined, params.get('sig') ?? undefined)).toBe(
      true,
    );
  });

  it('rejects expired signatures', () => {
    process.env.NODE_ENV = 'production';
    process.env.MEDIA_SIGNING_KEY = 'unit-test-media-key';
    const key = 'tid/branding/logo.png';
    const exp = String(Math.floor(Date.now() / 1000) - 10);
    const sig = signMediaKey(key, Number(exp));
    expect(verifyMediaSignature(key, exp, sig)).toBe(false);
  });
});
