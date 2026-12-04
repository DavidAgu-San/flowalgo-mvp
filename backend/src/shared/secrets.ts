import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager';
import { config } from './config';

const client = new SecretsManagerClient({});
let cached: Promise<string> | undefined;

/**
 * The Anthropic API key, read from Secrets Manager once per Lambda container
 * and reused for every later invocation in that container.
 */
export function getAnthropicApiKey(): Promise<string> {
  if (cached) return cached;
  const pending = client
    .send(new GetSecretValueCommand({ SecretId: config.anthropicSecretArn }))
    .then((res): string => {
      const key = res.SecretString?.trim();
      if (!key) throw new Error('The Anthropic API key secret is empty. See the README for how to set it.');
      return key;
    })
    .catch((err: unknown) => {
      cached = undefined; // retry on the next invocation
      throw err;
    });
  cached = pending;
  return pending;
}
