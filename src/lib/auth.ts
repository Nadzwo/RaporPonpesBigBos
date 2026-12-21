import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import type { StaffMember } from '@/types/db';

export interface AuthUserSummary {
  id: string;
  email?: string;
}

export interface AuthContext {
  user: AuthUserSummary | null;
  staff: StaffMember | null;
}

export const getCurrentStaff = cache(async (): Promise<AuthContext> => {
  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();

  if (claimsError || !claimsData?.claims?.sub) {
    return { user: null, staff: null };
  }

  const userId = String(claimsData.claims.sub);
  const email = typeof claimsData.claims.email === 'string' ? claimsData.claims.email : undefined;
  const user: AuthUserSummary = { id: userId, email };

  const { data: existingStaff } = await supabase
    .from('staff')
    .select('*')
    .eq('auth_user_id', userId)
    .eq('aktif', true)
    .maybeSingle();

  if (existingStaff) {
    return { user, staff: existingStaff as StaffMember };
  }

  const { data: claimed, error: claimError } = await supabase.rpc('claim_staff_profile');
  if (claimError) {
    console.error('claim_staff_profile error:', claimError.message);
    return { user, staff: null };
  }

  if (!claimed || !(claimed as StaffMember).id) {
    return { user, staff: null };
  }

  return { user, staff: claimed as StaffMember };
});
