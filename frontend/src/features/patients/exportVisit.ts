import { apiClient } from '@/lib/api'

function parseFilename(contentDisposition: string | null | undefined, fallback: string): string {
  if (!contentDisposition) return fallback
  const match = /filename="?([^";]+)"?/i.exec(contentDisposition)
  return match?.[1]?.trim() || fallback
}

export async function exportVisitJson(visitId: string): Promise<string> {
  const response = await apiClient.get<Blob>(`/api/visits/${visitId}/export/`, {
    params: { format: 'json' },
    responseType: 'blob',
  })

  const rawDisposition = response.headers['content-disposition']
  const contentDisposition = typeof rawDisposition === 'string' ? rawDisposition : null
  const filename = parseFilename(contentDisposition, `swarnote-visit-${visitId}.json`)
  const objectUrl = URL.createObjectURL(response.data)

  try {
    const link = document.createElement('a')
    link.href = objectUrl
    link.download = filename
    link.style.display = 'none'
    document.body.appendChild(link)
    link.click()
    link.remove()
  } finally {
    URL.revokeObjectURL(objectUrl)
  }

  return filename
}
