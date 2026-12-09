export type WorkspaceRoute =
  | { kind: 'timeline' }
  | { kind: 'new' }
  | { kind: 'visit'; visitId: string }

export interface AppRoute {
  patientId: string | null
  workspace: WorkspaceRoute
}

export function readRouteFromUrl(): AppRoute {
  const params = new URLSearchParams(window.location.search)
  const patient = params.get('patient')?.trim() || null
  if (!patient) {
    return { patientId: null, workspace: { kind: 'timeline' } }
  }

  const visitId = params.get('visit')?.trim() || null
  if (visitId) {
    return { patientId: patient, workspace: { kind: 'visit', visitId } }
  }

  if (params.get('view')?.trim() === 'new') {
    return { patientId: patient, workspace: { kind: 'new' } }
  }

  return { patientId: patient, workspace: { kind: 'timeline' } }
}

export function formatRouteUrl(route: AppRoute): string {
  const url = new URL(window.location.href)
  url.searchParams.delete('patient')
  url.searchParams.delete('view')
  url.searchParams.delete('visit')

  if (route.patientId) {
    url.searchParams.set('patient', route.patientId)
    if (route.workspace.kind === 'new') {
      url.searchParams.set('view', 'new')
    } else if (route.workspace.kind === 'visit') {
      url.searchParams.set('visit', route.workspace.visitId)
    }
  }

  return `${url.pathname}${url.search}${url.hash}`
}

export function navigateRoute(route: AppRoute, mode: 'push' | 'replace' = 'push'): void {
  const nextUrl = formatRouteUrl(route)
  const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`
  if (nextUrl === currentUrl) return

  if (mode === 'push') {
    window.history.pushState(route, '', nextUrl)
  } else {
    window.history.replaceState(route, '', nextUrl)
  }
}
