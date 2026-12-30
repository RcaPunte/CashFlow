import * as React from 'react';
import { useOrganization } from '@/features/profile/organization';
import { Button } from '@/components/ui/button';
import { ReportOrganisation } from '@/components/ReportOrganisation';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

type Download = (organisation: string) => void | Promise<void>;

/** For exports that do not already have a settings dialog. */
export function useReportDownload() {
  const profile = useOrganization();
  const [request, setRequest] = React.useState<{ title: string; download: Download }>();
  const [name, setName] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState(false);

  function ask(title: string, download: Download) {
    setName(profile.name);
    setFailed(false);
    setRequest({ title, download });
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!request || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await request.download(name.trim());
      setRequest(undefined);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const dialog = request && (
    <Dialog open onOpenChange={open => { if (!open && !busy) setRequest(undefined); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{request.title}</DialogTitle>
          <DialogDescription>Changes apply to this download only. Clear the name to omit it.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <ReportOrganisation value={name} onChange={setName} />
          {failed && <p role="alert">Could not create the report. Please try again.</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setRequest(undefined)}>Cancel</Button>
            <Button type="submit" loading={busy}>Download</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
  return { ask, dialog };
}
