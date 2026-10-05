import * as React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { ErrorState, LoadingState } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/alert-dialog';
import { Separator } from '@/components/ui/separator';
import { formatDateDMY } from '@/lib/date';
import { formatCurrency } from '@/lib/format';
import { ENTRY_TYPE_LABELS } from '@/lib/constants';
import { invalidateEntryData } from '@/lib/queryKeys';
import { toast, toastError } from '@/stores/toastStore';
import { useSelectedYear } from '@/hooks/useSelectedYear';
import { deleteEntry, fetchEntryById } from '@/features/cashbook/api';

/**
 * Port of `ledger/ui/ledger_details_page.dart` — a single entry's details plus
 * the E6 select / E7 delete pair from `ledger_details_controller.dart`.
 */
export default function LedgerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const year = useSelectedYear();
  const client = useQueryClient();
  const [confirmOpen, setConfirmOpen] = React.useState(false);

  const entryQuery = useQuery({
    queryKey: ['entry', id],
    queryFn: () => fetchEntryById(id as string),
    enabled: Boolean(id),
  });

  const deleteMutation = useMutation({
    mutationFn: (entryId: string) => deleteEntry(entryId),
    onSuccess: () => {
      invalidateEntryData(client, year);
      void client.invalidateQueries({ queryKey: ['ledger'] });
      toast({ title: 'Entry deleted', variant: 'success' });
      navigate('/ledger');
    },
    onError: (error) => toastError('Could not delete entry', (error as Error).message),
  });

  if (entryQuery.isLoading) return <LoadingState label="Loading entry…" />;
  if (entryQuery.isError) {
    return <ErrorState error={entryQuery.error} onRetry={() => void entryQuery.refetch()} />;
  }

  const entry = entryQuery.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Entry details"
        description={entry ? formatDateDMY(entry.date) : undefined}
        actions={
          <>
            <Button variant="outline" onClick={() => navigate('/ledger')}>
              <ArrowLeft />
              Back
            </Button>
            <Button variant="outline" onClick={() => navigate(`/entries/edit/${id}`)}>
              Edit
            </Button>
            <Button variant="destructive" onClick={() => setConfirmOpen(true)}>
              <Trash2 />
              Delete
            </Button>
          </>
        }
      />

      {!entry ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            This entry no longer exists.
          </CardContent>
        </Card>
      ) : (
        <Card className="max-w-2xl">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              {entry.description || 'Cash entry'}
              <Badge variant={entry.type === 'debit' ? 'success' : 'destructive'}>
                {ENTRY_TYPE_LABELS[entry.type]}
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Row label="Amount">
              <span
                className={
                  entry.type === 'debit'
                    ? 'num font-semibold text-success'
                    : 'num font-semibold text-destructive'
                }
              >
                {entry.type === 'debit' ? '+' : '−'}
                {formatCurrency(entry.amount)}
              </span>
            </Row>
            <Separator />
            <Row label="Account">{entry.accounts?.name ?? entry.account_id}</Row>
            <Separator />
            <Row label="Date">{formatDateDMY(entry.date)}</Row>
            <Separator />
            <Row label="Description">{entry.description || '—'}</Row>
            <Separator />
            <Row label="Category">{entry.category || '—'}</Row>
          </CardContent>
        </Card>
      )}

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Delete entry?"
        description="This cannot be undone."
        confirmLabel="Delete"
        destructive
        loading={deleteMutation.isPending}
        onConfirm={() => id && void deleteMutation.mutateAsync(id)}
      />
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right">{children}</span>
    </div>
  );
}
