import { useEffect, useState } from 'react'

type Theme = 'light' | 'dark'
const KEY = 'lianlian-theme'

export function applyStoredTheme() {
  const t = (localStorage.getItem(KEY) as Theme | null) ?? 'light'
  document.documentElement.dataset.theme = t
}

export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme as Theme) || 'light')
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem(KEY, theme)
  }, [theme])
  return [theme, () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))]
}
