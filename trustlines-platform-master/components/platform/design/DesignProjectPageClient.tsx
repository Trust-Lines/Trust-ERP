'use client';

import { useRouter } from 'next/navigation';
import { DesignCardView } from '@/components/platform/design/DesignCardView';
import type { DesignRow } from '@/lib/design/designProjects';

/** /design/<key>: the design card as a page; leaving it (Remove) goes back to the list. */
export function DesignProjectPageClient(props: { row: DesignRow; people: { id: string; full_name: string }[]; canEdit: boolean; today: string }) {
  const router = useRouter();
  return <DesignCardView {...props} asPage onClose={() => router.push('/design')} />;
}
