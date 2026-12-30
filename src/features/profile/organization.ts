import { useAuth } from '@/features/auth/AuthProvider';
import { supabase } from '@/lib/supabase';

export interface Organization {
  name: string;
  registration: string;
  address: string;
  email: string;
  phone: string;
  preparer: string;
}

export function readOrganization(value: unknown): Organization {
  const fields = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const text = (key: keyof Organization) => {
    const field = fields[key];
    return typeof field === 'string' ? field.trim() : '';
  };
  return {
    name: text('name'), registration: text('registration'), address: text('address'),
    email: text('email'), phone: text('phone'), preparer: text('preparer'),
  };
}

export function useOrganization() {
  const { user } = useAuth();
  return readOrganization(user?.user_metadata?.cashflow_organization);
}

// User-editable report preferences, independent of personal details and access roles.
export async function saveOrganization(organization: Organization) {
  const { error } = await supabase.auth.updateUser({
    data: { cashflow_organization: organization },
  });
  if (error) throw error;
}
