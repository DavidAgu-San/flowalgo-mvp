/** Small helpers around S3 and SQS. */
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createPresignedPost, type PresignedPost } from '@aws-sdk/s3-presigned-post';
import { SendMessageCommand, SQSClient } from '@aws-sdk/client-sqs';
import { config, MAX_PDF_BYTES } from './config';

const s3 = new S3Client({});
const sqs = new SQSClient({});

/** Message the API puts on the queue for the worker. S3 upload events share the same queue. */
export type JobMessage = { type: 'job'; jobId: string };

export async function enqueueJob(jobId: string): Promise<void> {
  const message: JobMessage = { type: 'job', jobId };
  await sqs.send(new SendMessageCommand({ QueueUrl: config.queueUrl, MessageBody: JSON.stringify(message) }));
}

/** Reads a whole object into memory, refusing anything larger than maxBytes. */
export async function readObject(bucket: string, key: string, maxBytes: number): Promise<Buffer> {
  const head = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
  if ((head.ContentLength ?? 0) > maxBytes) {
    throw new Error(`s3://${bucket}/${key} is larger than ${maxBytes} bytes`);
  }
  const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  return Buffer.from(await res.Body!.transformToByteArray());
}

export async function writeObject(bucket: string, key: string, body: string, contentType: string): Promise<void> {
  await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType }));
}

/**
 * A short-lived form the browser uses to upload a PDF straight to S3, so the
 * file never passes through the API. S3 itself enforces the size and type limits.
 */
export function createPdfUploadForm(key: string): Promise<PresignedPost> {
  return createPresignedPost(s3, {
    Bucket: config.uploadsBucket,
    Key: key,
    Expires: 300,
    Conditions: [
      ['content-length-range', 1, MAX_PDF_BYTES],
      ['eq', '$Content-Type', 'application/pdf'],
    ],
    Fields: { 'Content-Type': 'application/pdf' },
  });
}
