'use client'

import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ChartFrame, ChartTooltip, EmptyChart, SERIES, axisProps, cursorProps, gridProps } from './kit'

export type CohortPoint = { month: number } & Record<string, number | null>

/**
 * Revenue indexed to 100 at each company's first reported month, so companies
 * of very different size sit on one axis honestly — rather than a second
 * y-axis, which would let any pair be made to look alike.
 */
export function CohortChart({
  data,
  companies,
  valueKind = 'percent',
  label,
}: {
  data: CohortPoint[]
  companies: { key: string; name: string }[]
  valueKind?: 'percent' | 'currency'
  label: string
}) {
  if (!data.length || !companies.length) {
    return <EmptyChart message="Not enough approved history to compare yet." />
  }

  return (
    <ChartFrame height={320}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis
            dataKey="month"
            tickFormatter={(v: number) => `M${v + 1}`}
            {...axisProps}
          />
          <YAxis
            width={52}
            tickFormatter={(v: number) => (valueKind === 'percent' ? `${v}` : String(v))}
            {...axisProps}
          />
          <Tooltip
            cursor={cursorProps}
            content={<ChartTooltip kind={valueKind} labelIsMonth={false} />}
          />
          <Legend
            verticalAlign="top"
            align="left"
            height={30}
            iconType="plainline"
            iconSize={14}
            wrapperStyle={{ fontSize: 11, color: 'var(--fg-muted)' }}
          />
          {companies.slice(0, 6).map((c, i) => (
            <Line
              key={c.key}
              type="monotone"
              dataKey={c.key}
              name={c.name}
              stroke={SERIES[i % SERIES.length]}
              strokeWidth={2}
              dot={false}
              connectNulls
              isAnimationActive={false}
              activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--surface)' }}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
      <p className="mt-1 text-[11px] text-fg-subtle">{label}</p>
    </ChartFrame>
  )
}
