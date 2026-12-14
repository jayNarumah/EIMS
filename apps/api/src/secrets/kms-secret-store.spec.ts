describe('KmsSecretStore factory selection', () => {
  const previous = process.env.SECRET_VAULT_BACKEND;

  afterEach(() => {
    if (previous === undefined) {
      delete process.env.SECRET_VAULT_BACKEND;
    } else {
      process.env.SECRET_VAULT_BACKEND = previous;
    }
    jest.resetModules();
  });

  it('selects KmsSecretStore when SECRET_VAULT_BACKEND=kms', async () => {
    process.env.SECRET_VAULT_BACKEND = 'kms';
    process.env.AWS_REGION = 'eu-west-1';
    const { createSecretStore } = await import('./secret-store.factory');
    const { KmsSecretStore } = await import('./kms-secret-store');
    const store = createSecretStore();
    expect(store).toBeInstanceOf(KmsSecretStore);
  });
});
