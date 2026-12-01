import { Link } from 'react-router-dom'

export function NotFound() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-24 text-center">
      <h1 className="text-4xl font-bold text-white mb-4">Page not found</h1>
      <p className="text-slate-300 mb-8">There is no page at this address.</p>
      <Link
        to="/"
        className="inline-flex items-center justify-center px-6 py-3 bg-sky-500 hover:bg-sky-400 text-white font-medium rounded-lg transition-colors"
      >
        Back to home
      </Link>
    </div>
  )
}
