/** Settings passed in by Terraform as Lambda environment variables (infra/lambda.tf). */

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export const config = {
  get tableName() {
    return required('TABLE_NAME');
  },
  get uploadsBucket() {
    return required('UPLOADS_BUCKET');
  },
  get resultsBucket() {
    return required('RESULTS_BUCKET');
  },
  get queueUrl() {
    return required('QUEUE_URL');
  },
  get anthropicSecretArn() {
    return required('ANTHROPIC_SECRET_ARN');
  },
  get anthropicModel() {
    return process.env.ANTHROPIC_MODEL ?? 'claude-sonnet-5-5';
  },
  /** Shared secret CloudFront adds to every /api request, so the API only answers traffic that came through CloudFront. */
  get originVerifySecret() {
    return process.env.ORIGIN_VERIFY_SECRET ?? '';
  },
  /** SQS deliveries before a message moves to the dead-letter queue. Keep in sync with max_receive_count in infra/queue.tf. */
  get maxReceives() {
    return Number(process.env.MAX_RECEIVES ?? 3);
  },
};

// Limits shared by the API and the worker.
export const MAX_NOTES_CHARS = 20_000;
// 3 MB of PDF keeps requests to Claude small and fast.
export const MAX_PDF_BYTES = 3 * 1024 * 1024;
export const MAX_PDF_PAGES = 20;
/** History and job records are deleted by DynamoDB TTL after this many days. */
export const RECORD_TTL_DAYS = 90;
