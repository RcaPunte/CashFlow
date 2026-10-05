import { CalendarDays, ChevronDown } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { yearOptions } from '@/lib/constants';
import { useYearStore } from '@/stores/yearStore';

/**
 * Port of `YearSelector` (`financial_yeaer_selector.dart`).
 *
 * The picker window is `now.year - 5 … now.year + 4`, matching
 * `List.generate(10, (i) => DateTime.now().year - 5 + i)`.
 */
export function YearSelector({ className }: { className?: string }) {
  const year = useYearStore((s) => s.year);
  const setYear = useYearStore((s) => s.setYear);
  const years = yearOptions();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="secondary" size="sm" className={className}>
          <CalendarDays />
          <span className="num font-semibold">{year}</span>
          <ChevronDown className="opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-72 overflow-y-auto">
        <DropdownMenuLabel>Select year</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {years.map((option) => (
          <DropdownMenuItem
            key={option}
            onSelect={() => setYear(option)}
            className={option === year ? 'bg-accent font-semibold' : undefined}
          >
            <span className="num">{option}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
