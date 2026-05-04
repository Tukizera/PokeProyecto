import { HashRouter, Routes, Route } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Layout } from './components/layout/Layout'
import { Pokedex } from './pages/Pokedex'
import { PokemonDetail } from './pages/PokemonDetail'
import { TeamBuilder } from './pages/TeamBuilder'
import { Checklists } from './pages/Checklists'
import { TypeChart } from './pages/TypeChart'
import { BattleAdvisor } from './pages/BattleAdvisor'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      refetchOnWindowFocus: false,
    },
  },
})

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <HashRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<Pokedex />} />
            <Route path="/pokemon/:id" element={<PokemonDetail />} />
            <Route path="/team" element={<TeamBuilder />} />
            <Route path="/rival" element={<TeamBuilder mode="rival" />} />
            <Route path="/battle" element={<BattleAdvisor />} />
            <Route path="/checklists" element={<Checklists />} />
            <Route path="/typechart" element={<TypeChart />} />
          </Route>
        </Routes>
      </HashRouter>
    </QueryClientProvider>
  )
}
