import { NextResponse } from 'next/server';

const MAX_BODY_BYTES = 64 * 1024;
const MAX_REPORTS_PER_BATCH = 20;
const MAX_SAMPLE_LENGTH = 80;

const ALLOWED_CONTENT_TYPES = new Set([
  'application/reports+json',
  'application/csp-report',
  'application/json',
]);

interface SanitizedCspReport {
  type: string;
  documentURL?: string;
  blockedURL?: string;
  effectiveDirective?: string;
  disposition?: string;
  sourceFile?: string;
  lineNumber?: number;
  columnNumber?: number;
  sample?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }

  const lower = trimmed.toLowerCase();
  if (lower.startsWith('data:')) {
    return 'data:';
  }
  if (lower.startsWith('blob:')) {
    return 'blob:';
  }

  if (
    lower === 'inline' ||
    lower === "'inline'" ||
    lower === 'eval' ||
    lower === "'eval'" ||
    lower === 'self' ||
    lower === "'self'" ||
    lower === 'wasm-eval' ||
    lower === "'wasm-eval'"
  ) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return `${parsed.origin}${parsed.pathname}`;
    }
    return `${parsed.protocol}${parsed.pathname}`;
  } catch {
    const withoutQueryOrHash = trimmed.split('?')[0]?.split('#')[0]?.trim();
    return withoutQueryOrHash || undefined;
  }
}

function sanitizeString(value: unknown, maxLength = 200): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  return trimmed.slice(0, maxLength);
}

function sanitizeNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function sanitizeReportEntry(entry: unknown): SanitizedCspReport | null {
  if (!isRecord(entry)) {
    return null;
  }

  // Legacy application/csp-report format wraps fields inside `csp-report`
  if (isRecord(entry['csp-report'])) {
    const legacy = entry['csp-report'];
    return {
      type: 'csp-violation',
      documentURL: sanitizeUrl(legacy['document-uri']),
      blockedURL: sanitizeUrl(legacy['blocked-uri']),
      effectiveDirective: sanitizeString(
        legacy['effective-directive'] ?? legacy['violated-directive'],
      ),
      disposition: sanitizeString(legacy['disposition'], 32),
      sourceFile: sanitizeUrl(legacy['source-file']),
      lineNumber: sanitizeNumber(legacy['line-number']),
      columnNumber: sanitizeNumber(legacy['column-number']),
      sample: sanitizeString(legacy['script-sample'], MAX_SAMPLE_LENGTH),
    };
  }

  // Reporting API v1 (`application/reports+json`) places details under `body`
  const reportType = sanitizeString(entry.type, 64) ?? 'csp-violation';
  const body = isRecord(entry.body) ? entry.body : entry;

  return {
    type: reportType,
    documentURL: sanitizeUrl(body.documentURL ?? entry.url),
    blockedURL: sanitizeUrl(body.blockedURL),
    effectiveDirective: sanitizeString(body.effectiveDirective),
    disposition: sanitizeString(body.disposition, 32),
    sourceFile: sanitizeUrl(body.sourceFile),
    lineNumber: sanitizeNumber(body.lineNumber),
    columnNumber: sanitizeNumber(body.columnNumber),
    sample: sanitizeString(body.sample, MAX_SAMPLE_LENGTH),
  };
}

function extractSanitizedReports(payload: unknown): SanitizedCspReport[] {
  const entries = Array.isArray(payload) ? payload.slice(0, MAX_REPORTS_PER_BATCH) : [payload];
  const reports: SanitizedCspReport[] = [];

  for (const entry of entries) {
    const sanitized = sanitizeReportEntry(entry);
    if (sanitized) {
      reports.push(sanitized);
    }
  }

  return reports;
}

/**
 * Menerima laporan pelanggaran CSP (Reporting API `application/reports+json`
 * dan legacy `application/csp-report`), memvalidasi ukuran & Content-Type,
 * lalu mencatat ringkasan tersanitasi tanpa query string/PII.
 */
export async function POST(request: Request): Promise<Response> {
  const contentType = request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
  if (!contentType || !ALLOWED_CONTENT_TYPES.has(contentType)) {
    return NextResponse.json({ error: 'Unsupported Media Type' }, { status: 415 });
  }

  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'Payload Too Large' }, { status: 413 });
    }
  }

  const rawText = await request.text();
  if (new TextEncoder().encode(rawText).byteLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'Payload Too Large' }, { status: 413 });
  }

  if (!rawText.trim()) {
    return NextResponse.json({ error: 'Empty payload' }, { status: 400 });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const sanitizedReports = extractSanitizedReports(parsed);
  if (sanitizedReports.length > 0) {
    console.warn('[CSP-Report]', JSON.stringify(sanitizedReports));
  }

  return new NextResponse(null, { status: 204 });
}
