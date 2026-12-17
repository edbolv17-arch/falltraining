import { NextResponse } from 'next/server';
import { hasApiKey, models } from '@/lib/server/ai';
export const dynamic = 'force-dynamic';
export async function GET() {
  return NextResponse.json({ configured: hasApiKey(), models: hasApiKey() ? models() : null });
}
