import { Link, useLocation } from 'react-router-dom'
import {
  BookOpen,
  Terminal,
  Settings,
  FileText,
  Languages,
  FileCode,
} from 'lucide-react'

export const sidebarItems = [
  {
    title: 'Introduction',
    items: [
      { label: 'Getting Started', href: '/docs/getting-started', icon: BookOpen },
    ],
  },
  {
    title: 'Using CodeMap',
    items: [
      { label: 'CLI Reference', href: '/docs/cli', icon: Terminal },
      { label: 'Configuration', href: '/docs/configuration', icon: Settings },
      { label: 'Output Formats', href: '/docs/output', icon: FileText },
      { label: 'Supported Languages', href: '/docs/languages', icon: Languages },
    ],
  },
  {
    title: 'Reference',
    items: [
      { label: 'API Reference', href: '/docs/api', icon: FileCode },
    ],
  },
]

export function Sidebar() {
  const location = useLocation()

  return (
    <aside className="hidden md:block fixed left-0 top-16 w-64 h-[calc(100vh-4rem)] overflow-y-auto bg-slate-900 border-r border-slate-700 p-4">
      {sidebarItems.map((section) => (
        <div key={section.title} className="mb-6">
          <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
            {section.title}
          </h3>
          <ul className="space-y-1">
            {section.items.map((item) => {
              const Icon = item.icon
              const isActive = location.pathname === item.href
              return (
                <li key={item.href}>
                  <Link
                    to={item.href}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors ${
                      isActive
                        ? 'bg-sky-500/10 text-sky-400'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </aside>
  )
}

/** Compact docs navigation shown above the page on small screens. */
export function MobileDocsNav() {
  const location = useLocation()
  const items = sidebarItems.flatMap((section) => section.items)

  return (
    <nav className="md:hidden flex gap-2 overflow-x-auto px-4 py-3 border-b border-slate-700 bg-slate-900">
      {items.map((item) => (
        <Link
          key={item.href}
          to={item.href}
          className={`whitespace-nowrap px-3 py-1.5 rounded-lg text-sm ${
            location.pathname === item.href ? 'bg-sky-500/10 text-sky-400' : 'text-slate-300 hover:text-white'
          }`}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  )
}
