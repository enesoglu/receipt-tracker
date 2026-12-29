import { useTranslation } from 'react-i18next';
import { Money } from '../../components/ui/Money';
import type { CurrencyMonthlySpendingGroup } from './spending-helpers';

/** Exact monthly amounts and receipt counts, independent of the plotted range. */
export function SpendingTotals({
  groups,
  activeMonth,
  onSelectMonth,
}: {
  groups: CurrencyMonthlySpendingGroup[];
  activeMonth: string;
  onSelectMonth: (month: string) => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="mb-5 flex min-w-0 flex-col gap-4">
      {groups.map((group) => (
        <table key={group.currency} className="w-full text-left text-small">
          <caption className="mb-2 text-left font-bold">
            {t('spending.monthlyTotals', { currency: group.currency })}
          </caption>
          <thead>
            <tr>
              <th scope="col">{t('ui.month')}</th>
              <th scope="col">{t('spending.receipts')}</th>
              <th scope="col" className="text-right">
                {t('common.total')}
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
