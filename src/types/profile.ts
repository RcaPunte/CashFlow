export interface Profile {
  /** = `auth.users.id` */
  id: string;
  full_name?: string | null;
  /** ⚠️ `phone_no`, never `phone` (project_docs.md §3.3.1 #2). */
  phone_no?: string | null;
  role?: string | null;
  created_at?: string;
}

export interface ProfileInput {
  full_name?: string | null;
  phone_no?: string | null;
  role?: string | null;
}
