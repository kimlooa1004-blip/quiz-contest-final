import { NextResponse } from 'next/server';

export function bad(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}
export function ok<T extends object>(body: T = {} as T) {
  return NextResponse.json({ ok: true, ...body });
}
/** 요청 본문을 안전하게 읽는다. 깨졌으면 빈 객체. */
export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const v = await req.json();
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
export function str(v: unknown, max = 10000): string {
  return typeof v === 'string' ? v.slice(0, max) : '';
}
