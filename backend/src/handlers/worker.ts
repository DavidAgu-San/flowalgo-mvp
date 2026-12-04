/**
 * Worker Lambda, triggered by the SQS jobs queue. The queue receives two kinds of messages:
 *
 *   1. {"type":"job","jobId":"..."}   sent by the API when someone clicks Generate on the website
 *   2. S3 "ObjectCreated" events      sent by S3 when a file lands in the uploads bucket under incoming/
 *
 * Either way the worker loads the notes (and PDF, if any), calls Claude, saves the
 * result JSON and Mermaid file to the results bucket, and marks the job DONE in DynamoDB.
 *
 * Failures: problems with the input (bad PDF, model refusal) fail the job straight away.
 * Temporary problems (rate limits, outages) are thrown so SQS retries the message;
 * after MAX_RECEIVES attempts it moves to the dead-letter queue and a CloudWatch alarm fires.
 */
import { createHash } from 'node:crypto';
import type { S3Event, SQSBatchResponse, SQSEvent, SQSRecord } from 'aws-lambda';
import { readObject, writeObject, type JobMessage } from '../shared/aws';
import { config, MAX_NOTES_CHARS, MAX_PDF_BYTES } from '../shared/config';
import { FlowchartError, generateFlowchart } from '../shared/flowchart';
import { createJob, getJob, markDone, markFailed, markProcessing, newJob } from '../shared/jobs';

const NOTES_FILE = /\.(txt|md)$/i;
const MANIFEST_FILE = /\.json$/i;
const MAX_NOTES_FILE_BYTES = 256 * 1024;

const log = (event: string, fields: Record<string, unknown>) => console.log(JSON.stringify({ event, ...fields }));

export async function handler(event: SQSEvent): Promise<SQSBatchResponse> {
  const batchItemFailures: SQSBatchResponse['batchItemFailures'] = [];
  for (const record of event.Records) {
    try {
      await handleRecord(record);
    } catch (err) {
      log('record_failed', { messageId: record.messageId, error: String(err) });
      batchItemFailures.push({ itemIdentifier: record.messageId });
    }
  }
  // Only the failed messages go back on the queue (needs ReportBatchItemFailures, set in infra/queue.tf).
  return { batchItemFailures };
}

async function handleRecord(record: SQSRecord): Promise<void> {
  const receiveCount = Number(record.attributes.ApproximateReceiveCount ?? 1);
  const body = JSON.parse(record.body) as Partial<JobMessage> & Partial<S3Event> & { Event?: string };

  if (body.Event === 's3:TestEvent') return; // S3 sends this once when the notification is set up

  if (body.type === 'job' && body.jobId) {
    await runJob(body.jobId, receiveCount);
    return;
  }

  if (body.Records) {
    for (const s3Record of body.Records) {
      if (!s3Record.eventName.startsWith('ObjectCreated')) continue;
      const bucket = s3Record.s3.bucket.name;
      // Keys in S3 events are URL-encoded, with spaces as "+".
      const key = decodeURIComponent(s3Record.s3.object.key.replace(/\+/g, ' '));
      const jobId = await createJobFromUpload(bucket, key, s3Record.s3.object.eTag ?? '');
      if (jobId) await runJob(jobId, receiveCount);
    }
    return;
  }

  log('unknown_message', { messageId: record.messageId });
}

/**
 * Turns a file in incoming/ into a job. The job ID is derived from the file's key and
 * contents, so a redelivered event reuses the same job instead of creating a duplicate.
 *
 *   incoming/<name>.txt or .md   the file is the notes
 *   incoming/<name>.json         {"notes": "...", "pdf": "incoming/<syllabus>.pdf"}  (pdf optional)
 */
async function createJobFromUpload(bucket: string, key: string, eTag: string): Promise<string | undefined> {
  if (!key.startsWith('incoming/')) return undefined;
  const id = `s3-${createHash('sha256').update(`${bucket}/${key}/${eTag}`).digest('hex').slice(0, 32)}`;
  if (await getJob(id)) return id;

  let notes = '';
  let pdfKey: string | undefined;
  let problem: string | undefined;
  try {
    const text = (await readObject(bucket, key, MAX_NOTES_FILE_BYTES)).toString('utf8');
    if (NOTES_FILE.test(key)) {
      notes = text;
    } else if (MANIFEST_FILE.test(key)) {
      const manifest = JSON.parse(text) as { notes?: unknown; pdf?: unknown };
      notes = typeof manifest.notes === 'string' ? manifest.notes : '';
      if (manifest.pdf !== undefined) {
        if (typeof manifest.pdf !== 'string' || !/^incoming\/.+\.pdf$/i.test(manifest.pdf)) {
          problem = '"pdf" must be the key of a PDF under incoming/, e.g. "incoming/syllabus.pdf".';
        } else {
          pdfKey = manifest.pdf;
        }
      }
    } else {
      return undefined; // PDFs and other files are only used when a manifest points at them
    }
  } catch (err) {
    problem = `Could not read ${key}: ${err instanceof SyntaxError ? 'invalid JSON' : String(err)}`;
  }
  if (!problem && !notes.trim()) problem = 'The file has no notes.';
  if (!problem && notes.length > MAX_NOTES_CHARS) problem = `Notes are limited to ${MAX_NOTES_CHARS} characters.`;

  const job = newJob({
    id,
    owner: 'batch',
    source: 's3',
    notes: notes.slice(0, MAX_NOTES_CHARS),
    sourceKey: key,
    pdfKey,
    pdfName: pdfKey?.split('/').pop(),
  });
  if (!job.title) job.title = key.split('/').pop() ?? key;
  await createJob(job);
  log('job_created', { jobId: id, source: 's3', key });

  if (problem) {
    await markFailed(id, problem);
    return undefined;
  }
  return id;
}

async function runJob(jobId: string, receiveCount: number): Promise<void> {
  const job = await getJob(jobId);
  if (!job) {
    log('job_missing', { jobId });
    return;
  }
  if (job.status === 'DONE' || job.status === 'FAILED') return;
  if (!(await markProcessing(jobId))) return;

  const started = Date.now();
  try {
    let pdf: Buffer | undefined;
    if (job.pdfKey) {
      try {
        pdf = await readObject(config.uploadsBucket, job.pdfKey, MAX_PDF_BYTES);
      } catch (err) {
        const name = (err as { name?: string }).name;
        if (name === 'NoSuchKey' || name === 'NotFound') {
          throw new FlowchartError('The attached PDF could not be found. Upload it again.');
        }
        if (String(err).includes('larger than')) throw new FlowchartError('The PDF is larger than 3 MB.');
        throw err;
      }
    }

    const result = await generateFlowchart({ notes: job.notes, pdf });

    const resultKey = `results/${jobId}.json`;
    const completedAt = new Date().toISOString();
    await Promise.all([
      writeObject(
        config.resultsBucket,
        resultKey,
        JSON.stringify(
          { id: jobId, source: job.source, sourceKey: job.sourceKey, title: job.title, notes: job.notes, pdfName: job.pdfName, ...result, createdAt: job.createdAt, completedAt },
          null,
          2,
        ),
        'application/json',
      ),
      writeObject(config.resultsBucket, `results/${jobId}.mmd`, result.mermaid, 'text/plain; charset=utf-8'),
    ]);
    await markDone(jobId, result, resultKey);
    log('job_done', { jobId, source: job.source, ms: Date.now() - started });
  } catch (err) {
    const message = err instanceof FlowchartError ? err.message : 'Something went wrong while drawing the flowchart.';
    const retryable = !(err instanceof FlowchartError) || err.retryable;

    if (!retryable) {
      await markFailed(jobId, message);
      log('job_failed', { jobId, error: message, retried: false });
      return; // nothing to retry: let SQS delete the message
    }
    if (receiveCount >= config.maxReceives) {
      await markFailed(jobId, `${message} Gave up after ${receiveCount} attempts.`);
      log('job_failed', { jobId, error: String(err), retried: true });
    }
    throw err; // SQS retries it, or moves it to the dead-letter queue after the last attempt
  }
}
