import { Link } from 'react-router-dom'
import { Github, Package } from 'lucide-react'
import { GITHUB_URL, NPM_URL } from './links'

export function Footer() {
  return (
    <footer className="bg-slate-900 border-t border-slate-700">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          {/* Brand */}
          <div className="col-span-1 md:col-span-2">
            <div className="flex items-center gap-2 mb-4">
              <img src="/logo.svg" alt="CodeMap" className="w-8 h-8" />
              <span className="font-bold text-xl text-white">CodeMap</span>
            </div>
            <p className="text-slate-400 text-sm max-w-md">
              A zero-dependency CLI and TypeScript library that turns a codebase into a compact
              structural map for LLM context windows.
            </p>
          </div>

          {/* Links */}
          <div>
            <h4 className="font-semibold text-white mb-4">Documentation</h4>
            <ul className="space-y-2 text-sm">
              <li>
                <Link to="/docs/getting-started" className="text-slate-400 hover:text-white transition-colors">
                  Getting Started
                </Link>
              </li>
              <li>
                <Link to="/docs/cli" className="text-slate-400 hover:text-white transition-colors">
                  CLI Reference
                </Link>
              </li>
              <li>
                <Link to="/docs/api" className="text-slate-400 hover:text-white transition-colors">
                  API Reference
                </Link>
              </li>
              <li>
                <Link to="/examples" className="text-slate-400 hover:text-white transition-colors">
                  Examples
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="font-semibold text-white mb-4">Project</h4>
            <ul className="space-y-2 text-sm">
              <li>
                <a
                  href={GITHUB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 text-slate-400 hover:text-white transition-colors"
                >
                  <Github className="w-4 h-4" />
                  GitHub
                </a>
              </li>
              <li>
                <a
                  href={NPM_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 text-slate-400 hover:text-white transition-colors"
                >
                  <Package className="w-4 h-4" />
                  npm
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 pt-8 border-t border-slate-700">
          <p className="text-center text-slate-400 text-sm">
            &copy; {new Date().getFullYear()} Ersin KOC. CodeMap is released under the MIT License.
          </p>
        </div>
      </div>
    </footer>
  )
}
