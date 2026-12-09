/** Pure gate for demo seeding — kept separate for unit tests. */
export function shouldRunDemoSeed(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.NODE_ENV === 'production') {
    return false;
  }
  if (env.SEED_DEMO_DATA !== 'true') {
    return false;
  }
  const nodeEnv = env.NODE_ENV ?? 'development';
  if (nodeEnv === 'development' || nodeEnv === 'test') {
    return true;
  }
  return env.ALLOW_DEV_DEFAULTS === 'true';
}
