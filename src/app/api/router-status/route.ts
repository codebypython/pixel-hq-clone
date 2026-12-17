import { NextResponse } from 'next/server';
import {
  fetchRouterStatus,
  offlineRouterStatus,
} from '../../../lib/server-router';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request): Promise<NextResponse> {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');

  if (
    url.search !== '' ||
    (origin !== null && origin !== url.origin) ||
    request.headers.get('sec-fetch-site') === 'cross-site'
  ) {
    return NextResponse.json(offlineRouterStatus(), {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  const status = await fetchRouterStatus(request.signal);

  return NextResponse.json(status, {
    status: 200,
    headers: { 'Cache-Control': 'no-store' },
  });
}
