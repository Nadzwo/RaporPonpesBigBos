import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const rawNext = searchParams.get('next') || '/';
  const safeNext = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/';

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=missing_code`);
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    console.error('OAuth callback exchange error:', error.message);
    return NextResponse.redirect(`${origin}/login?error=oauth_failed`);
  }

  const { data: claimed, error: claimError } = await supabase.rpc('claim_staff_profile');
  if (claimError) {
    console.error('claim_staff_profile callback error:', claimError.message);
  }

  const claimedStaff = claimed as { id?: string; role?: string; onboarding_done?: boolean } | null;
  if (claimedStaff?.id && claimedStaff.role !== 'admin' && !claimedStaff.onboarding_done) {
    return NextResponse.redirect(`${origin}/onboarding`);
  }

  return NextResponse.redirect(`${origin}${safeNext}`);
}
