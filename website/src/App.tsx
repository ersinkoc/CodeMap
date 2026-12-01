import { Routes, Route } from 'react-router-dom'
import { Layout } from './components/Layout'
import { Home } from './pages/Home'
import { GettingStarted } from './pages/docs/GettingStarted'
import { CLIReference } from './pages/docs/CLIReference'
import { Configuration } from './pages/docs/Configuration'
import { OutputFormats } from './pages/docs/OutputFormats'
import { Languages } from './pages/docs/Languages'
import { APIReference } from './pages/docs/APIReference'
import { Examples } from './pages/Examples'
import { NotFound } from './pages/NotFound'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="docs">
          <Route index element={<GettingStarted />} />
          <Route path="getting-started" element={<GettingStarted />} />
          <Route path="cli" element={<CLIReference />} />
          <Route path="configuration" element={<Configuration />} />
          <Route path="output" element={<OutputFormats />} />
          <Route path="languages" element={<Languages />} />
          <Route path="api" element={<APIReference />} />
        </Route>
        <Route path="examples" element={<Examples />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
