import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { VIEW_AS_COOKIE, VIEW_AS_RO_COOKIE, VIEW_AS_USER_COOKIE } from '@/lib/viewAs';

export async function POST() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  // Signing out ends any View as role / View as person too.
  const jar = await cookies();
  for (const name of [VIEW_AS_COOKIE, VIEW_AS_USER_COOKIE, VIEW_AS_RO_COOKIE]) jar.delete(name);
  redirect('/login');
}
