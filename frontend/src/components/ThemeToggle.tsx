import { useState } from 'react'
import { Moon, Sun } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  applyThemeToDocument,
  getStoredTheme,
  persistTheme,
  resolveTheme,
  useOptionalTheme,
  type ResolvedTheme,
} from '@/lib/theme'

export function ThemeToggle() {
  const themeCtx = useOptionalTheme()
  const [fallbackResolved, setFallbackResolved] = useState<ResolvedTheme>(() => {
    if (typeof document !== 'undefined' && document.documentElement.classList.contains('dark')) {
      return 'dark'
    }
    return resolveTheme(getStoredTheme())
  })

  const resolvedTheme = themeCtx?.resolvedTheme ?? fallbackResolved
  const isDark = resolvedTheme === 'dark'

  function handleToggle() {
    if (themeCtx) {
      themeCtx.toggleTheme()
      return
    }
    const next: ResolvedTheme = isDark ? 'light' : 'dark'
    persistTheme(next)
    applyThemeToDocument(next)
    setFallbackResolved(next)
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      onClick={handleToggle}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      aria-pressed={isDark}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className="min-h-9 min-w-9 transition-transform duration-100 ease-out active:scale-[0.97]"
    >
      {isDark ? (
        <Sun className="size-4 text-warning" aria-hidden="true" />
      ) : (
        <Moon className="size-4 text-muted-foreground" aria-hidden="true" />
      )}
    </Button>
  )
}
