/**
 * HTTP API Lambda, behind API Gateway and CloudFront (/api/*).
 *
 *   POST /api/uploads      -> presigned S3 form for uploading a reference PDF
 *   POST /api/jobs         -> queue a flowchart job, returns 202 + job ID
 *   GET  /api/jobs/{id}    -> job status and, once done, the flowchart
 *   GET  /api/history      -> the caller's recent jobs (?owner=<browser ID>)
 *
 * Generation happens in the worker Lambda, not here: Claude can take longer
 * than API Gateway's 30-second limit, and the queue smooths out traffic spikes.
 */
import { randomUUID } from 'node:crypto';
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { createPdfUploadForm, enqueueJob } from '../shared/aws';
import { config, MAX_NOTES_CHARS, MAX_PDF_BYTES } from '../shared/config';
import { createJob, getJob, listJobs, markFailed, newJob, type Job } from '../shared/jobs';

const OWNER_PATTERN = /^[\w-]{8,64}$/;
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const PDF_KEY_PATTERN = new RegExp(`^attachments/${UUID}\\.pdf$`);
const JOB_ID_PATTERN = /^[\w-]{1,80}$/;

type Response = APIGatewayProxyResultV2;

function json(statusCode: number, body: unknown): Response {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: JSON.stringify(body),
  };
}

const error = (statusCode: number, message: string) => json(statusCode, { error: message });

function parseBody(event: APIGatewayProxyEventV2): Record<string, unknown> | undefined {
  if (!event.body) return {};
  try {
    const text = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

/** The fields of a job the website needs. Leaves out internal ones such as bucket keys. */
function publicJob(job: Job) {
  return {
    id: job.id,
    status: job.status,
    source: job.source,
    title: job.title,
    notes: job.notes,
    pdfName: job.pdfName,
    summary: job.summary,
    mermaid: job.mermaid,
    inferred: job.inferred ?? [],
    error: job.error,
    createdAt: job.createdAt,
  };
}

async function createUpload(body: Record<string, unknown>): Promise<Response> {
  const { contentType, size } = body;
  if (contentType !== 'application/pdf') return error(400, 'Please choose a PDF file.');
  if (typeof size !== 'number' || size <= 0 || size > MAX_PDF_BYTES) {
    return error(413, 'That PDF is larger than 3 MB. Try a shorter excerpt of the syllabus.');
  }
  const key = `attachments/${randomUUID()}.pdf`;
  const form = await createPdfUploadForm(key);
  return json(200, { key, url: form.url, fields: form.fields });
}

async function createJobFromRequest(body: Record<string, unknown>): Promise<Response> {
  const { notes, owner, pdfKey, pdfName } = body;
  if (typeof notes !== 'string' || !notes.trim()) return error(400, 'Please paste some process notes first.');
  if (notes.length > MAX_NOTES_CHARS) return error(413, `Notes are limited to ${MAX_NOTES_CHARS.toLocaleString()} characters.`);
  if (typeof owner !== 'string' || !OWNER_PATTERN.test(owner)) return error(400, 'Missing or invalid owner ID.');
  if (pdfKey !== undefined && (typeof pdfKey !== 'string' || !PDF_KEY_PATTERN.test(pdfKey))) {
    return error(400, 'Invalid PDF reference. Upload the PDF again.');
  }

  const job = newJob({
    id: randomUUID(),
    owner,
    source: 'web',
    notes,
    pdfKey: pdfKey as string | undefined,
    pdfName: typeof pdfName === 'string' ? pdfName.slice(0, 200) : undefined,
  });
  await createJob(job);
  try {
    await enqueueJob(job.id);
  } catch (err) {
    await markFailed(job.id, 'Could not queue the job. Try again.');
    throw err;
  }
  return json(202, publicJob(job));
}

export async function handler(event: APIGatewayProxyEventV2): Promise<Response> {
  // Only accept requests that came through CloudFront, which adds this header.
  const secret = config.originVerifySecret;
  if (secret && event.headers['x-origin-verify'] !== secret) return error(403, 'Forbidden');

  try {
    switch (event.routeKey) {
      case 'POST /api/uploads': {
        const body = parseBody(event);
        return body ? await createUpload(body) : error(400, 'Request body must be JSON.');
      }
      case 'POST /api/jobs': {
        const body = parseBody(event);
        return body ? await createJobFromRequest(body) : error(400, 'Request body must be JSON.');
      }
      case 'GET /api/jobs/{id}': {
        const id = event.pathParameters?.id ?? '';
        if (!JOB_ID_PATTERN.test(id)) return error(400, 'Invalid job ID.');
        const job = await getJob(id);
        return job ? json(200, publicJob(job)) : error(404, 'Job not found.');
      }
      case 'GET /api/history': {
        const owner = event.queryStringParameters?.owner ?? '';
        if (!OWNER_PATTERN.test(owner)) return error(400, 'Missing or invalid owner ID.');
        const jobs = await listJobs(owner);
        return json(200, { items: jobs.map(publicJob) });
      }
      default:
        return error(404, 'Not found.');
    }
  } catch (err) {
    console.error(JSON.stringify({ event: 'api_error', route: event.routeKey, error: String(err) }));
    return error(500, 'Something went wrong. Try again.');
  }
}
