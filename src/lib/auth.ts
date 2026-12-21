import { createClient } from '@/lib/supabase/server';
import type { StaffMember } from '@/types/db';
import type { User } from '@supabase/supabase-js';

export interface AuthContext {
  user: User | null;
  staff: StaffMember | null;
}

export async function getCurrentStaff(): Promise<AuthContext> {
  const supabase = await createClient();
  const {
    data: { user },
    error: userError
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return { user: null, staff: null };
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
}
