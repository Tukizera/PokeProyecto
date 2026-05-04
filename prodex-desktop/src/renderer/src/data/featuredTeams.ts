// Equipos reales de torneos — Pokémon Champions Reg M-A
// Fuente: Victory Road (victoryroad.pro/champions-replica) + Pikalytics top teams

export interface FeaturedTeam {
  id: string
  player: string
  handle: string
  countryFlag: string
  archetype: string
  source: string
  pokemon: string[] // PokéAPI slugs, 6 entradas
}

export const FEATURED_TEAMS: FeaturedTeam[] = [
  // — Pikalytics Top Teams ——————————————————————————————————————
  {
    id: 'pt1',
    player: 'mudhiman',
    handle: 'mudhiman',
    countryFlag: '🇺🇸',
    archetype: 'Sun / Tailwind',
    source: 'The Grand Champions Festival — 1er lugar (19-1-0)',
    pokemon: ['charizard', 'floette-eternal', 'garchomp', 'kingambit', 'aerodactyl', 'basculegion'],
  },
  {
    id: 'pt2',
    player: 'Hyungwoo Shin',
    handle: 'HyungwooShin',
    countryFlag: '🇰🇷',
    archetype: 'Sun / Bulky',
    source: 'The Champions Arena — 2do lugar (11-2)',
    pokemon: ['charizard', 'sneasler', 'milotic', 'garchomp', 'incineroar', 'venusaur'],
  },
  {
    id: 'pt3',
    player: 'Z2R Feitosa',
    handle: 'Z2RFeitosa',
    countryFlag: '🇧🇷',
    archetype: 'Tailwind / Offense',
    source: 'LIGA DA COMUNIDADE #2 — 3er lugar (15-0-0)',
    pokemon: ['talonflame', 'garchomp', 'basculegion', 'kingambit', 'sneasler', 'floette-eternal'],
  },

  // — Victory Road Replica Teams (Reg M-A, 12 Apr 2026) ————————
  {
    id: 'vr1',
    player: 'Wyatt McDonald',
    handle: 'Wyatt',
    countryFlag: '🇺🇸',
    archetype: 'Rain',
    source: 'Victory Road — Early Meta',
    pokemon: ['starmie', 'pelipper', 'sneasler', 'maushold', 'aegislash', 'archaludon'],
  },
  {
    id: 'vr2',
    player: 'Wyatt McDonald',
    handle: 'Wyatt',
    countryFlag: '🇺🇸',
    archetype: 'Sun',
    source: 'Victory Road — Early Meta',
    pokemon: ['charizard', 'floette-eternal', 'incineroar', 'venusaur', 'aerodactyl', 'garchomp'],
  },
  {
    id: 'vr3',
    player: 'Juan Benítez',
    handle: 'Palo',
    countryFlag: '🇪🇸',
    archetype: 'Trick Room',
    source: 'Victory Road — Early Meta',
    pokemon: ['glimmora', 'incineroar', 'gyarados', 'conkeldurr', 'mimikyu', 'hydreigon'],
  },
  {
    id: 'vr4',
    player: 'Daniel Song',
    handle: 'dansong',
    countryFlag: '🇺🇸',
    archetype: 'Balance',
    source: 'Victory Road — Early Meta',
    pokemon: ['kangaskhan', 'arcanine', 'gyarados', 'sneasler', 'aegislash', 'hydreigon'],
  },
  {
    id: 'vr5',
    player: 'Tyler Betcher',
    handle: 'Tyler',
    countryFlag: '🇺🇸',
    archetype: 'Sun',
    source: 'Victory Road — Early Meta',
    pokemon: ['charizard', 'venusaur', 'sneasler', 'farigiraf', 'kingambit', 'garchomp'],
  },
  {
    id: 'vr6',
    player: 'Marco Guillén',
    handle: 'Chompy',
    countryFlag: '🇪🇸',
    archetype: 'Balance',
    source: 'Victory Road — Early Meta',
    pokemon: ['floette-eternal', 'incineroar', 'sinistcha', 'orthworm', 'dragonite', 'garchomp'],
  },
  {
    id: 'vr7',
    player: 'Hyuma Hara',
    handle: 'Anya',
    countryFlag: '🇯🇵',
    archetype: 'Offense / Snow',
    source: 'Victory Road — Early Meta',
    pokemon: ['froslass', 'gengar', 'basculegion', 'sneasler', 'kingambit', 'garchomp'],
  },
  {
    id: 'vr8',
    player: 'Hijito Kihara',
    handle: 'シリル',
    countryFlag: '🇯🇵',
    archetype: 'Trick Room',
    source: 'Victory Road — Early Meta',
    pokemon: ['drampa', 'pinsir', 'incineroar', 'primarina', 'mudsdale', 'mimikyu'],
  },
  {
    id: 'vr9',
    player: 'Davide Cognetta',
    handle: 'Desu',
    countryFlag: '🇮🇹',
    archetype: 'Rain',
    source: 'Victory Road — Early Meta',
    pokemon: ['dragonite', 'palafin', 'politoed', 'farigiraf', 'aegislash', 'sylveon'],
  },
  {
    id: 'vr10',
    player: 'Jiang Jin-Hao',
    handle: 'PsyR&R',
    countryFlag: '🇹🇼',
    archetype: 'Sun',
    source: 'Victory Road — Early Meta',
    pokemon: ['charizard', 'incineroar', 'milotic', 'venusaur', 'gardevoir', 'garchomp'],
  },
  {
    id: 'vr11',
    player: 'Wang Yi-Liang',
    handle: '小Yee',
    countryFlag: '🇹🇼',
    archetype: 'Rain',
    source: 'Victory Road — Early Meta',
    pokemon: ['kangaskhan', 'incineroar', 'basculegion', 'pelipper', 'tinkaton', 'archaludon'],
  },
  {
    id: 'vr12',
    player: 'Joji Kaieda',
    handle: 'Suica',
    countryFlag: '🇯🇵',
    archetype: 'Sun / Hybrid',
    source: 'Victory Road — Early Meta',
    pokemon: ['charizard', 'incineroar', 'basculegion', 'venusaur', 'sneasler', 'garchomp'],
  },
  {
    id: 'vr13',
    player: 'Kshaunish Shaik',
    handle: 'Spactula',
    countryFlag: '🇺🇸',
    archetype: 'Offense',
    source: 'Victory Road — Early Meta',
    pokemon: ['froslass', 'incineroar', 'basculegion', 'sneasler', 'sinistcha', 'kingambit'],
  },
  {
    id: 'vr14',
    player: 'Abdullah Mohayyuddin',
    handle: 'sempra',
    countryFlag: '🇨🇦',
    archetype: 'Tailwind',
    source: 'Victory Road — Early Meta',
    pokemon: ['charizard', 'kangaskhan', 'basculegion', 'sneasler', 'whimsicott', 'farigiraf'],
  },
  {
    id: 'vr15',
    player: 'Mattia Cognetta',
    handle: 'Magic Rana',
    countryFlag: '🇮🇹',
    archetype: 'Sun',
    source: 'Victory Road — Early Meta',
    pokemon: ['charizard', 'incineroar', 'venusaur', 'sneasler', 'whimsicott', 'hydreigon'],
  },
  {
    id: 'vr16',
    player: 'Lee Provost',
    handle: 'Osirus',
    countryFlag: '🇬🇧',
    archetype: 'Sand',
    source: 'Victory Road — Early Meta',
    pokemon: ['tyranitar', 'incineroar', 'rotom-wash', 'excadrill', 'sneasler', 'corviknight'],
  },
  {
    id: 'vr17',
    player: 'Mao Harada',
    handle: 'Sasisu',
    countryFlag: '🇯🇵',
    archetype: 'Trick Room',
    source: 'Victory Road — Early Meta',
    pokemon: ['kangaskhan', 'incineroar', 'volcarona', 'milotic', 'sinistcha', 'kommo-o'],
  },
  {
    id: 'vr18',
    player: 'Matt Bruno',
    handle: 'Bruneaux',
    countryFlag: '🇵🇹',
    archetype: 'Balance',
    source: 'Victory Road — Early Meta',
    pokemon: ['gyarados', 'raichu', 'whimsicott', 'orthworm', 'gardevoir', 'garchomp'],
  },
]

export const ARCHETYPES = ['Sun', 'Rain', 'Sand', 'Trick Room', 'Tailwind', 'Offense', 'Balance', 'Hybrid']
