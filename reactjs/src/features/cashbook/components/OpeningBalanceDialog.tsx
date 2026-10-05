import * as React from 'react';
import { Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useSelectedYear } from '@/hooks/useSelectedYear';
import { formatCurrency } from '@/lib/format';
import { useOpeningBalance, useSaveOpeningBalance } from '../hooks';

interface OpeningBalanceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * **Feature A — new in the React port.**
 *
 * `opening_balances` is read-only in Flutter (there is no `insert`/`update`
 * anywhere in `lib/`; rows are seeded directly in the DB — project_docs.md §5.1,
 * §10 #17). This dialog adds the missing write path. It performs a
 * read-modify-write (not `upsert`) because the table has no unique index on
 * `(user_id, year)`; `supabase/opening_balance_rls.sql` adds the index + policies.
 */
export function OpeningBalanceDialog({ open, onOpenChange }: OpeningBalanceDialogProps) {
  const year = useSelectedYear();
  const { data: current, isLoading } = useOpeningBalance(year);
  const saveOpeningBalance = useSaveOpeningBalance();

  const [amount, setAmount] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);

  // Seed the field whenever the dialog opens or the stored value changes.
  React.useEffect(() => {
    if (open && !isLoading) setAmount(current != null ? String(current) : '0');
  }, [open, isLoading, current]);

  async function handleSave() {
    setError(null);
    const parsed = Number(amount);
    if (amount.trim() === '' || !Number.isFinite(parsed)) {
      setError('Enter a valid amount');
      return;
    }
    try {
      await saveOpeningBalance.mutateAsync(parsed);
      onOpenChange(false);
    } catch {
      // The mutation's onError already raised a toast.
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Wallet className="h-4 w-4" />
            Opening balance · {year}
          </DialogTitle>
          <DialogDescription>
            The cash carried over into {year}. It seeds the monthly running balances and the
            dashboard opening figures.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Label htmlFor="opening-balance">Amount (₹)</Label>
          <Input
            id="opening-balance"
            type="number"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
          />
          {current != null ? (
            <p className="text-xs text-muted-foreground">
              Currently saved: {formatCurrency(current)}
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm font-medium text-destructive">
              {error}
            </p>
          ) : null}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void handleSave()} loading={saveOpeningBalance.isPending}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
