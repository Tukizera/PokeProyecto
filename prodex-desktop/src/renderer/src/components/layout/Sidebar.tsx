import { NavLink, useLocation } from 'react-router-dom'
import { useAppStore } from '@/store/appStore'
import { ALL_TYPES, TYPE_COLORS } from '@/data/typeColors'

const NAV_ITEMS = [
  {
    to: '/',
    label: 'Pokédex',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
        <circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/>
        <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
      </svg>
    ),
  },
  {
    to: '/team',
    label: 'Equipo',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
        <circle cx="9" cy="7" r="4"/>
        <path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>
      </svg>
    ),
  },
  {
    to: '/rival',
    label: 'Rival',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
        <path d="M14.5 17.5L3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/><path d="M2 2l20 20"/>
        <path d="M3 6l4-3"/><path d="M21 21l-2-2"/>
      </svg>
    ),
  },
  {
    to: '/checklists',
    label: 'Listas',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
        <polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>
      </svg>
    ),
  },
  {
    to: '/battle',
    label: 'Batalla',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
        <path d="M14.5 17.5L3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/><path d="M2 2l20 20"/>
      </svg>
    ),
  },
  {
    to: '/typechart',
    label: 'Tipos',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
        <polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>
      </svg>
    ),
  },
]

export function Sidebar() {
  const location = useLocation()
  const isPokedex = location.pathname === '/'
  const { selectedTypes, toggleTypeFilter, clearTypeFilters } = useAppStore()

  return (
    <aside className="w-52 bg-bg-secondary border-r border-surface-border flex flex-col shrink-0">
      {/* Logo */}
      <div className="p-4 pb-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-accent flex items-center justify-center shadow-glow">
            <span className="text-white font-bold text-sm">P</span>
          </div>
          <div>
            <div className="text-text-primary font-bold text-base leading-tight">ProDex</div>
            <div className="text-text-muted text-[10px] leading-tight">Champions Edition</div>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="px-2 pt-2 space-y-0.5">
        {NAV_ITEMS.map(item => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${
                isActive
                  ? 'bg-accent/20 text-accent'
                  : 'text-text-secondary hover:bg-surface-hover hover:text-text-primary'
              }`
            }
          >
            {item.icon}
            {item.label}
          </NavLink>
        ))}
      </nav>

      {/* Type filter - only on Pokédex */}
      {isPokedex && (
        <div className="mt-4 px-3 flex-1 overflow-y-auto">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-semibold uppercase tracking-widest text-text-muted">Filtrar por tipo</span>
            {selectedTypes.length > 0 && (
              <button
                onClick={clearTypeFilters}
                className="text-[10px] text-accent hover:text-accent-light transition-colors"
              >
                Limpiar
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5 pb-4">
            {ALL_TYPES.map(type => {
              const active = selectedTypes.includes(type)
              const color = TYPE_COLORS[type]
              return (
                <button
                  key={type}
                  onClick={() => toggleTypeFilter(type)}
                  className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full transition-all"
                  style={{
                    backgroundColor: active ? color : `${color}22`,
                    color: active ? '#fff' : color,
                    border: `1px solid ${color}55`,
                  }}
                >
                  {type}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </aside>
  )
}
