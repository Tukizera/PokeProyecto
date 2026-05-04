import { STAT_COLORS, STAT_NAMES } from '@/data/typeColors'

interface Props {
  stat: string
  value: number
  max?: number
}

export function StatBar({ stat, value, max = 255 }: Props) {
  const color = STAT_COLORS[stat] ?? '#aaa'
  const pct = Math.min((value / max) * 100, 100)
  const label = STAT_NAMES[stat] ?? stat

  return (
    <div className="flex items-center gap-3">
      <span className="w-20 text-right text-xs text-text-secondary shrink-0">{label}</span>
      <span className="w-8 text-right text-sm font-semibold text-text-primary shrink-0">{value}</span>
      <div className="flex-1 h-2 rounded-full bg-white/10 overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
    </div>
  )
}
