import { Text, useYAxisTicks } from 'recharts';
import { formatMoney } from '../../components/ui/format';

/** Keeps the axis labels compact until rounding would duplicate a label. */
export function PriceAxisTick({
  x,
  y,
  value,
  currency,
}: {
  x: number | string;
  y: number | string;
  value: number;
  currency: string;
}) {
  const ticks = useYAxisTicks();
  const values = [...new Set(ticks?.map(({ value }) => String(value)))];
  const format = (amount: string, digits: number) =>
    formatMoney(amount, currency, undefined, '—', 'narrowSymbol', digits);
  const digits =
    [0, 2, 3, 4, 5, 6].find(
      (digits) =>
        new Set(values.map((amount) => format(amount, digits))).size ===
        values.length,
    ) ?? 6;

  return (
    <Text
      x={x}
      y={y}
      textAnchor="end"
      verticalAnchor="middle"
      fill="var(--color-quiet)"
      fontSize={14}
    >
      {format(String(value), digits)}
    </Text>
  );
}
