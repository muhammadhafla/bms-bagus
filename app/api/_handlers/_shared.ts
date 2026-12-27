import { NextResponse } from 'next/server';
import { z } from 'zod';

type ParseSuccess<T> = { data: T; error: null };
type ParseFailure = { data: null; error: NextResponse };

export async function parseUuidParam(
  params: Promise<{ id: string }>,
  label: string,
): Promise<ParseSuccess<string> | ParseFailure> {
  const rawId = (await params).id;
  const parsed = z.uuid().safeParse(rawId);
  if (!parsed.success) {
    return {
      data: null,
      error: NextResponse.json({ error: `${label} tidak valid` }, { status: 400 }),
    };
  }
  return { data: parsed.data, error: null };
}

export async function parseJsonBody<T extends z.ZodType>(
  request: Request,
  schema: T,
  fallbackMessage: string,
): Promise<ParseSuccess<z.infer<T>> | ParseFailure> {
  const rawBody = await request.json().catch(() => null);
  const parsed = schema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      data: null,
      error: NextResponse.json(
        { error: parsed.error.issues[0]?.message || fallbackMessage },
        { status: 400 },
      ),
    };
  }
  return { data: parsed.data, error: null };
}

export async function withApiErrorBoundary(
  handler: () => Promise<NextResponse>,
  logLabel?: string,
): Promise<NextResponse> {
  try {
    return await handler();
  } catch (err: unknown) {
    if (logLabel) {
      console.error('[api]', logLabel, err);
    }
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
