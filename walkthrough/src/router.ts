import { useEffect, useState } from 'react'

/** Hash routes, so the app works from static hosting (GitHub Pages) with no server rewrites. */
export function useRoute(): string[] {
  const read = () => location.hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean)
  const [parts, setParts] = useState(read)
  useEffect(() => {
    const on = () => setParts(read())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return parts
}

export const query = () => new URLSearchParams(location.hash.split('?')[1] ?? '')
export const go = (path: string) => {
  location.hash = path.startsWith('#') ? path : `#${path}`
}
