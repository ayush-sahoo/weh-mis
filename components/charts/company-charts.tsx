'use client'

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { formatMonth } from '@/lib/utils'
import {
  ChartFrame,
  ChartTooltip,
  EmptyChart,
  SERIES,
  axisProps,
  compactAxisTick,
  cursorProps,
  gridProps,
} from './kit'

export type MonthRow = {
  period_month: string
  revenue_net: number | null
  cm1: number | null
  cm2: number | null
  cm1_pct: number | null
  cm2_pct: number | null
  gross_margin_pct: number | null
  cogs: number | null
  fulfilment_cost: number | null
  packaging_cost: number | null
  payment_gateway_cost: number | null
  marketing_spend: number | null
  salaries: number | null
  other_opex: number | null
  net_burn: number | null
  cash_balance: number | null
  runway_months: number | null
  orders: number | null
  headcount: number | null
}

const monthTick = (v: string) => formatMonth(v).replace(' 20', " '")

/** Single series, so no legend box — the card title names it. */
export function RevenueTrend({ data }: { data: MonthRow[] }) {
  if (!data.length) return <EmptyChart message="No approved months yet." />
  return (
    <ChartFrame>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="revFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.22} />
              <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="period_month" tickFormatter={monthTick} {...axisProps} />
          <YAxis tickFormatter={compactAxisTick} width={52} {...axisProps} />
          <Tooltip
            cursor={cursorProps}
            content={<ChartTooltip kind="currency" />}
          />
          <Area
            type="monotone"
            dataKey="revenue_net"
            name="Net revenue"
            stroke="var(--chart-1)"
            strokeWidth={2}
            fill="url(#revFill)"
            dot={false}
            activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--surface)' }}
          
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </ChartFrame>
  )
}

/**
 * Margins share one percent axis, so they belong on one chart. Revenue is a
 * different scale and deliberately lives in its own chart above — never a
 * second y-axis.
 */
export function MarginTrend({ data }: { data: MonthRow[] }) {
  if (!data.length) return <EmptyChart message="No approved months yet." />
  const series = [
    { key: 'gross_margin_pct', name: 'Gross margin', color: SERIES[2] },
    { key: 'cm1_pct', name: 'CM1', color: SERIES[0] },
    { key: 'cm2_pct', name: 'CM2', color: SERIES[1] },
  ]
  return (
    <ChartFrame>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="period_month" tickFormatter={monthTick} {...axisProps} />
          <YAxis
            tickFormatter={(v: number) => `${v}%`}
            width={44}
            {...axisProps}
          />
          <Tooltip cursor={cursorProps} content={<ChartTooltip kind="percent" />} />
          <Legend
            verticalAlign="top"
            align="left"
            height={28}
            iconType="plainline"
            iconSize={14}
            wrapperStyle={{ fontSize: 11, color: 'var(--fg-muted)' }}
          />
          {series.map((s) => (
            <Line
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.name}
              stroke={s.color}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--surface)' }}
            
            isAnimationActive={false}
          />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </ChartFrame>
  )
}

/** Stacked cost base. 2px surface gaps between segments keep them legible. */
export function CostStructure({ data }: { data: MonthRow[] }) {
  if (!data.length) return <EmptyChart message="No approved months yet." />
  const series = [
    { key: 'cogs', name: 'COGS', color: SERIES[0] },
    { key: 'fulfilment_cost', name: 'Fulfilment', color: SERIES[2] },
    { key: 'marketing_spend', name: 'Marketing', color: SERIES[1] },
    { key: 'salaries', name: 'Salaries', color: SERIES[3] },
    { key: 'other_opex', name: 'Other opex', color: SERIES[4] },
  ]
  return (
    <ChartFrame height={260}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="period_month" tickFormatter={monthTick} {...axisProps} />
          <YAxis tickFormatter={compactAxisTick} width={52} {...axisProps} />
          <Tooltip
            cursor={{ fill: 'var(--surface-2)' }}
            content={<ChartTooltip kind="currency" />}
          />
          <Legend
            verticalAlign="top"
            align="left"
            height={28}
            iconType="square"
            iconSize={9}
            wrapperStyle={{ fontSize: 11, color: 'var(--fg-muted)' }}
          />
          {series.map((s, i) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              name={s.name}
              stackId="cost"
              fill={s.color}
              stroke="var(--surface)"
              strokeWidth={2}
              radius={i === series.length - 1 ? [4, 4, 0, 0] : 0}
            
            isAnimationActive={false}
          />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  )
}

export function CashTrend({ data }: { data: MonthRow[] }) {
  if (!data.length) return <EmptyChart message="No approved months yet." />
  return (
    <ChartFrame height={200}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="period_month" tickFormatter={monthTick} {...axisProps} />
          <YAxis tickFormatter={compactAxisTick} width={52} {...axisProps} />
          <Tooltip cursor={cursorProps} content={<ChartTooltip kind="currency" />} />
          <Line
            type="monotone"
            dataKey="cash_balance"
            name="Closing cash"
            stroke="var(--chart-3)"
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--surface)' }}
          
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartFrame>
  )
}

/** Burn is its own chart, not a second axis on cash. Bars go red when burning. */
export function BurnTrend({ data }: { data: MonthRow[] }) {
  if (!data.length) return <EmptyChart message="No approved months yet." />
  return (
    <ChartFrame height={200}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="period_month" tickFormatter={monthTick} {...axisProps} />
          <YAxis tickFormatter={compactAxisTick} width={52} {...axisProps} />
          <Tooltip
            cursor={{ fill: 'var(--surface-2)' }}
            content={<ChartTooltip kind="currency" />}
          />
          <Bar dataKey="net_burn" name="Net burn" radius={[4, 4, 0, 0]}
            isAnimationActive={false}
          >
            {data.map((row, i) => (
              <Cell
                key={i}
                fill={(row.net_burn ?? 0) > 0 ? 'var(--chart-2)' : 'var(--chart-6)'}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  )
}

/** Table-sized trend line. No axes, no tooltip — the row carries the numbers. */
export function Sparkline({
  data,
  dataKey = 'revenue_net',
}: {
  data: MonthRow[]
  dataKey?: keyof MonthRow
}) {
  if (data.length < 2) return <div className="h-7 w-20" />
  return (
    <div className="h-7 w-20">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 3, right: 2, bottom: 3, left: 2 }}>
          <Line
            type="monotone"
            dataKey={dataKey as string}
            stroke="var(--chart-1)"
            strokeWidth={1.5}
            dot={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
