import { NextResponse } from 'next/server';
import { requireProductionWrite } from '@/lib/production/guard';
import { knownCustomTypes } from '@/lib/production/customTypes';

export const dynamic = 'force-dynamic';

// The custom types already on the board with their PF short codes (Edit Types / new case forms:
// a known name is reused, a new one asks for its short code).
export async function GET() {
  const { admin, deny } = await requireProductionWrite('page.production');
  if (deny) return deny;
  return NextResponse.json({ types: await knownCustomTypes(admin) });
}
