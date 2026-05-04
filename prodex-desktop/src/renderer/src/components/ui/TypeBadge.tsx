import { TYPE_COLORS, TYPE_NAMES_ES } from '@/data/typeColors'

interface Props {
  type: string
  size?: 'sm' | 'md' | 'lg'
}

export function TypeBadge({ type, size = 'md' }: Props) {
  const color = TYPE_COLORS[type] ?? '#888'
  const label = TYPE_NAMES_ES[type] ?? type

  const sizeClasses = {
    sm: 'text-[10px] px-1.5 py-0.5',
    md: 'text-xs px-2.5 py-1',
    lg: 'text-sm px-3 py-1.5',
  }

  return (
    <span
      className={`inline-block rounded-full font-semibold tracking-wide uppercase ${sizeClasses[size]}`}
      style={{ backgroundColor: color, color: '#fff', textShadow: '0 1px 2px rgba(0,0,0,0.5)' }}
    >
      {label}
    </span>
  )
}
