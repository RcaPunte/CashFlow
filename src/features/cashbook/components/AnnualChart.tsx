import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCompactCurrency, formatCurrency } from '@/lib/format';
import type { MonthlyChartItem } from '../monthlySummary';

const COLORS = {
  receipts: '#16a34a',
  expenses: '#dc2626',
  closing: '#2563eb',
} as const;

/**
 * Recharts port of `annual_barline_chart.dart`: bars for monthly receipts and
 * expenses plus a line for the closing balance (project_docs.md §10 #10).
 */
export function AnnualChart({ items, height = 320 }: { items: MonthlyChartItem[]; height?: number }) {
  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={items} margin={{ top: 8, right: 12, bottom: 0, left: 8 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="monthLabel" tickLine={false} axisLine={false} fontSize={12} />
          <YAxis
            tickLine={false}
            axisLine={false}
            fontSize={12}
            width={64}
            tickFormatter={(value: number) => formatCompactCurrency(value)}
          />
          <Tooltip
            formatter={(value: number, name) => [formatCurrency(value), name]}
            labelFormatter={(label) => String(label)}
          />
          <Legend />
          <Bar dataKey="receipts" name="Receipts" fill={COLORS.receipts} radius={[4, 4, 0, 0]} />
          <Bar dataKey="expenses" name="Expenses" fill={COLORS.expenses} radius={[4, 4, 0, 0]} />
          <Line
            type="monotone"
            dataKey="closingBalance"
            name="Closing balance"
            stroke={COLORS.closing}
            strokeWidth={2}
            dot={{ r: 2 }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export { COLORS as chartColors };
