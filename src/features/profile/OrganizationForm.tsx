import * as React from 'react';
import { Building2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toastSuccess } from '@/stores/toastStore';
import { readOrganization, saveOrganization, useOrganization } from './organization';

export function OrganizationForm() {
  const organization = useOrganization();
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = readOrganization(Object.fromEntries(new FormData(event.currentTarget)));
    if (!values.name) {
      setError('Enter the organisation name.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await saveOrganization(values);
      toastSuccess('Organisation profile saved');
    } catch {
      setError('Could not save the organisation profile. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card id="organization" className="max-w-xl scroll-mt-20">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Building2 className="h-4 w-4" /> Organisation profile
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Reports use the organisation name by default. Annual statements also use the preparer.
          Other details stay in your profile.
        </p>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit}>
          <fieldset disabled={saving} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="org-name">Organisation name (required)</Label>
              <Input id="org-name" name="name" autoComplete="organization" required maxLength={80}
                defaultValue={organization.name} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="org-registration">Registration number</Label>
              <Input id="org-registration" name="registration" maxLength={50}
                defaultValue={organization.registration} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="org-preparer">Default preparer</Label>
              <Input id="org-preparer" name="preparer" maxLength={50} defaultValue={organization.preparer} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="org-email">Organisation email</Label>
              <Input id="org-email" name="email" type="email" maxLength={254} defaultValue={organization.email} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="org-phone">Office phone</Label>
              <Input id="org-phone" name="phone" type="tel" maxLength={32} defaultValue={organization.phone} />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="org-address">Postal address</Label>
              <Textarea id="org-address" name="address" rows={3} maxLength={350}
                defaultValue={organization.address} />
            </div>
            {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
            <div className="flex justify-end sm:col-span-2">
              <Button type="submit" loading={saving}>Save organisation</Button>
            </div>
          </fieldset>
        </form>
      </CardContent>
    </Card>
  );
}
