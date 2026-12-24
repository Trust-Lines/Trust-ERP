import { redirect } from 'next/navigation';

// T-Lines PM → Board is gone (2026-12-22): the main Dashboard is the board. Old links land there,
// keeping the T-Lines / Trust Lines view.
export default async function TlinesPmBoardPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view } = await searchParams;
  redirect(view ? `/dashboard?view=${encodeURIComponent(view)}` : '/dashboard');
}
