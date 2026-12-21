import { redirect } from 'next/navigation';
import { getCurrentStaff } from '@/lib/auth';
import { PendingApproval } from '@/components/PendingApproval';

export const dynamic = 'force-dynamic';

export default async function PrintPreviewPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const { user, staff } = await getCurrentStaff();
  if (!user) redirect('/login');
  if (!staff) return <PendingApproval email={user.email || '(email tidak tersedia)'} />;

  const { id } = await params;
  redirect(`/api/pdf/${encodeURIComponent(id)}?preview=1`);
}
