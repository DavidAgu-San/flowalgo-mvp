/**
 * Job records in DynamoDB. One item per flowchart request, whether it came from
 * the website or from a file dropped into the uploads bucket.
 *
 * Table key: id. Global secondary index "byOwner" (owner + createdAt) powers the History tab.
 */
import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { config, RECORD_TTL_DAYS } from './config';
import type { Flowchart } from './flowchart';

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

export type JobStatus = 'QUEUED' | 'PROCESSING' | 'DONE' | 'FAILED';

export type Job = {
  id: string;
  /** Anonymous browser ID from the website, or "batch" for files dropped into S3. */
  owner: string;
  source: 'web' | 's3';
  status: JobStatus;
  title: string;
  notes: string;
  /** Key of the reference PDF in the uploads bucket, if one was attached. */
  pdfKey?: string;
  pdfName?: string;
  /** For S3 uploads: the key of the file that started the job. */
  sourceKey?: string;
  summary?: string;
  mermaid?: string;
  inferred?: Flowchart['inferred'];
  /** Key of the full result JSON in the results bucket. */
  resultKey?: string;
  error?: string;
  createdAt: string;
  updatedAt: string;
  /** Unix seconds. DynamoDB TTL deletes the item after this time. */
  expiresAt: number;
};

export function titleFromNotes(notes: string): string {
  return notes.trim().split('\n')[0].replace(/^[-\d.\s]+/, '').slice(0, 60);
}

export function newJob(fields: Pick<Job, 'id' | 'owner' | 'source' | 'notes'> & Partial<Job>): Job {
  const now = new Date();
  return {
    status: 'QUEUED',
    title: titleFromNotes(fields.notes),
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    expiresAt: Math.floor(now.getTime() / 1000) + RECORD_TTL_DAYS * 24 * 60 * 60,
    ...fields,
  };
}

/** Saves a new job. Returns false if a job with this ID already exists. */
export async function createJob(job: Job): Promise<boolean> {
  try {
    await db.send(
      new PutCommand({
        TableName: config.tableName,
        Item: job,
        ConditionExpression: 'attribute_not_exists(id)',
      }),
    );
    return true;
  } catch (err) {
    if (err instanceof ConditionalCheckFailedException) return false;
    throw err;
  }
}

export async function getJob(id: string): Promise<Job | undefined> {
  const res = await db.send(new GetCommand({ TableName: config.tableName, Key: { id } }));
  return res.Item as Job | undefined;
}

export async function listJobs(owner: string, limit = 50): Promise<Job[]> {
  const res = await db.send(
    new QueryCommand({
      TableName: config.tableName,
      IndexName: 'byOwner',
      KeyConditionExpression: '#owner = :owner',
      ExpressionAttributeNames: { '#owner': 'owner' },
      ExpressionAttributeValues: { ':owner': owner },
      ScanIndexForward: false, // newest first
      Limit: limit,
    }),
  );
  return (res.Items ?? []) as Job[];
}

/**
 * Claims a job for processing. Returns false if it is already finished, so a
 * message SQS delivers twice doesn't call Claude twice.
 */
export async function markProcessing(id: string): Promise<boolean> {
  try {
    await db.send(
      new UpdateCommand({
        TableName: config.tableName,
        Key: { id },
        UpdateExpression: 'SET #status = :processing, updatedAt = :now',
        ConditionExpression: 'attribute_exists(id) AND #status <> :done',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: { ':processing': 'PROCESSING', ':done': 'DONE', ':now': new Date().toISOString() },
      }),
    );
    return true;
  } catch (err) {
    if (err instanceof ConditionalCheckFailedException) return false;
    throw err;
  }
}

export async function markDone(id: string, result: Flowchart, resultKey: string): Promise<void> {
  await db.send(
    new UpdateCommand({
      TableName: config.tableName,
      Key: { id },
      UpdateExpression:
        'SET #status = :done, summary = :summary, mermaid = :mermaid, inferred = :inferred, resultKey = :resultKey, updatedAt = :now REMOVE #error',
      ExpressionAttributeNames: { '#status': 'status', '#error': 'error' },
      ExpressionAttributeValues: {
        ':done': 'DONE',
        ':summary': result.summary,
        ':mermaid': result.mermaid,
        ':inferred': result.inferred,
        ':resultKey': resultKey,
        ':now': new Date().toISOString(),
      },
    }),
  );
}

export async function markFailed(id: string, message: string): Promise<void> {
  await db.send(
    new UpdateCommand({
      TableName: config.tableName,
      Key: { id },
      UpdateExpression: 'SET #status = :failed, #error = :error, updatedAt = :now',
      ExpressionAttributeNames: { '#status': 'status', '#error': 'error' },
      ExpressionAttributeValues: { ':failed': 'FAILED', ':error': message, ':now': new Date().toISOString() },
    }),
  );
}
