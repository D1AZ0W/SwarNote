import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

import type { Role } from '@/types/api'

const ROLE_STORAGE_KEY = 'swarnote.role'

let fallbackRole: Role = 'doctor'

function isRole(value: string | null): value is Role {
  return value === 'doctor' || value === 'nurse'
}

export function getCurrentRole(): Role {
  try {
    const stored = window.localStorage.getItem(ROLE_STORAGE_KEY)
    return isRole(stored) ? stored : 'doctor'
  } catch {
    return fallbackRole
  }
}

export function setCurrentRole(role: Role): void {
  fallbackRole = role
  try {
    window.localStorage.setItem(ROLE_STORAGE_KEY, role)
  } catch {
    // Storage unavailable; keep in-memory fallback.
  }
}

interface RoleContextValue {
  role: Role
  setRole: (role: Role) => void
}

const RoleContext = createContext<RoleContextValue | null>(null)

export function RoleProvider({ children }: { children: ReactNode }) {
  const [role, setRoleState] = useState<Role>(() => getCurrentRole())

  const setRole = useCallback((nextRole: Role) => {
    setCurrentRole(nextRole)
    setRoleState(nextRole)
  }, [])

  const value = useMemo(() => ({ role, setRole }), [role, setRole])

  return <RoleContext.Provider value={value}>{children}</RoleContext.Provider>
}

export function useRole(): RoleContextValue {
  const ctx = useContext(RoleContext)
  if (!ctx) {
    throw new Error('useRole must be used within RoleProvider')
  }
  return ctx
}
