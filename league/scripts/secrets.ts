/** What Google lets you download when an OAuth client is made. */
type ClientFile = {
  web?: { client_id?: string; client_secret?: string; redirect_uris?: string[] };
};

export type Secrets = Record<
  'GOOGLE_CLIENT_ID' | 'GOOGLE_CLIENT_SECRET' | 'FINGERPRINT_KEY',
  string
>;

/**
 * The server's secrets and the address that Google sends players back to. The fingerprint key is
 * kept if there is one: with a new key, nobody would find their nickname again.
 */
export function secretsFrom(file: unknown, earlier: Partial<Secrets>, newKey: () => string) {
  const { client_id, client_secret, redirect_uris = [] } = (file as ClientFile).web ?? {};
  if (!client_id || !client_secret) {
    throw new Error('This is not the file of an OAuth client of the type "Web application".');
  }
  const back = redirect_uris.find(
    (uri) => uri.startsWith('https://') && uri.endsWith('/sign-in/back'),
  );
  if (!back) {
    throw new Error('The client has no redirect address that ends in /sign-in/back.');
  }
  const secrets: Secrets = {
    GOOGLE_CLIENT_ID: client_id,
    GOOGLE_CLIENT_SECRET: client_secret,
    FINGERPRINT_KEY: earlier.FINGERPRINT_KEY ?? newKey(),
  };
  return { secrets, back };
}
