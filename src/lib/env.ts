export function getEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing server configuration: ${name}`);
  return value;
}

export function getOptionalEnv(name: string): string | undefined {
  return process.env[name] || undefined;
}

export function getAppUrl(): URL {
  return new URL(getEnv("NEXT_PUBLIC_APP_URL"));
}
