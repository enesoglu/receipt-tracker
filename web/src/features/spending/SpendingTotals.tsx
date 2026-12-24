import { Link } from 'react-router';
import { Money } from '../../components/ui/Money';
import type { CurrencyMonthlySpendingGroup } from './spending-helpers';

/** Exact monthly amounts and receipt counts, independent of the plotted range. */
export function SpendingTotals({
  groups,
  activeMonth,
  onSelectMonth,
  chartMonths,
  onChangeChartMonths,
  receiptsHref,
}: {
  groups: CurrencyMonthlySpendingGroup[];
  activeMonth: string;
  onSelectMonth: (month: string) => void;
  chartMonths: number;
  onChangeChartMonths: (months: number) => void;
  receiptsHref: string;
}) {
  return (
    <div className="mb-5 flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-2 md:hidden">
        <label className="flex flex-col gap-1 font-medium">
          Chart period
          <select
            className="min-h-11 rounded-control border-2 border-edge bg-paper px-3"
            value={chartMonths}
            onChange={(event) =>
              onChangeChartMonths(Number(event.target.value))
            }
          >
            <option value={6}>6 months</option>
            <option value={12}>Year</option>
          </select>
        </label>
        <Link
          to={receiptsHref}
          className="inline-flex min-h-11 items-center font-semibold underline"
        >
          Show receipts
        </Link>
      </div>
      {groups.map((group) => (
        <table key={group.currency} className="w-full text-left text-small">
          <caption className="mb-2 text-left font-bold">
            {group.currency} monthly totals
          </caption>
          <thead>
            <tr>
              <th scope="col">Month</th>
              <th scope="col">Receipts</th>
              <th scope="col" className="text-right">
                Total
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {[...group.rows].reverse().map((row) => (
              <tr key={row.month}>
                <th scope="row">
                  <button
                    type="button"
                    aria-pressed={activeMonth === row.month}
                    onClick={() => onSelectMonth(row.month)}
                    className="min-h-11 font-medium hover:underline"
                  >
                    {row.monthLabel}
                  </button>
                </th>
                <td>{row.receiptCount}</td>
                <td className="text-right">
                  <Money narrow value={row.amount} currency={group.currency} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ))}
    </div>
  );
}
