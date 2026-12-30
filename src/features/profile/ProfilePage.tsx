import * as React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, LogOut } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { ErrorState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { useAuth } from '@/features/auth/AuthProvider';
import { OrganizationForm } from './OrganizationForm';
import { useProfile, useSaveProfile } from './useProfile';

/**
 * Port of `user_profile/ui/user_profile.dart`.
 *
 * The Flutter save was commented out (project_docs.md §3.5.5); the React port
 * wires the `profiles` upsert and reads/writes **`phone_no`** (never `phone`).
 */
export default function ProfilePage() {
  const navigate = useNavigate();
  const { hash } = useLocation();
  const organizationFirst = hash === '#organization';
  const { user, signOut } = useAuth();
  const profileQuery = useProfile();
  const saveProfile = useSaveProfile();

  const [fullName, setFullName] = React.useState('');
  const [phoneNo, setPhoneNo] = React.useState('');
  const [role, setRole] = React.useState('');
  const [hydrated, setHydrated] = React.useState(false);

  React.useEffect(() => {
    if (hydrated || !profileQuery.data) return;
    setFullName(profileQuery.data.full_name ?? '');
    setPhoneNo(profileQuery.data.phone_no ?? '');
    setRole(profileQuery.data.role ?? '');
    setHydrated(true);
  }, [profileQuery.data, hydrated]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await saveProfile.mutateAsync({ full_name: fullName, phone_no: phoneNo, role });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Profile"
        description={user?.email}
        actions={
          <>
            <Button variant="outline" onClick={() => navigate(-1)}>
              <ArrowLeft />
              Back
            </Button>
            <Button variant="outline" onClick={() => void signOut()}>
              <LogOut />
              Log out
            </Button>
          </>
        }
      />

      {organizationFirst && <OrganizationForm key={user?.id} />}

      {profileQuery.isLoading ? (
        <LoadingState label="Loading profile…" />
      ) : profileQuery.isError ? (
        <ErrorState error={profileQuery.error} onRetry={() => void profileQuery.refetch()} />
      ) : (
        <Card className="max-w-xl">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Your details</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="profile-email">Email</Label>
                <Input id="profile-email" value={user?.email ?? ''} disabled />
              </div>
              <div className="space-y-2">
                <Label htmlFor="profile-name">Full name</Label>
                <Input
                  id="profile-name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your name"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="profile-phone">Phone number</Label>
                <Input
                  id="profile-phone"
                  value={phoneNo}
                  onChange={(e) => setPhoneNo(e.target.value)}
                  placeholder="+91 …"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="profile-role">Role</Label>
                <Input
                  id="profile-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="user"
                />
              </div>

              <Separator />

              <div className="flex justify-end">
                <Button type="submit" loading={saveProfile.isPending}>
                  Save profile
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
      {!organizationFirst && <OrganizationForm key={user?.id} />}
    </div>
  );
}
