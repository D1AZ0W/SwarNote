import { expect, test as base } from '@playwright/test'

interface AllowedHttpError {
  status: number
  urlPattern: RegExp
}

type ErrorGuardFixtures = {
  allowHttpError: (status: number, urlPattern: RegExp) => void
}

export const test = base.extend<ErrorGuardFixtures>({
  allowHttpError: [
    async ({ page }, provide) => {
      const allowedHttpErrors: AllowedHttpError[] = []
      const pageErrors: string[] = []
      const consoleErrors: string[] = []

      page.on('pageerror', (error) => {
        pageErrors.push(error.stack ?? error.message)
      })

      page.on('console', (message) => {
        if (message.type() !== 'error') return
        const text = message.text()
        const url = message.location().url
        const isExpectedNetworkLog = allowedHttpErrors.some(
          ({ status, urlPattern }) =>
            text.startsWith(
              `Failed to load resource: the server responded with a status of ${status}`,
            ) && urlPattern.test(url),
        )
        if (!isExpectedNetworkLog) {
          consoleErrors.push(url ? `${text} (${url})` : text)
        }
      })

      await provide((status: number, urlPattern: RegExp) => {
        allowedHttpErrors.push({ status, urlPattern })
      })

      expect(pageErrors, `Uncaught page errors:\n${pageErrors.join('\n')}`).toEqual([])
      expect(consoleErrors, `Browser console errors:\n${consoleErrors.join('\n')}`).toEqual([])
    },
    { auto: true },
  ],
})

export { expect }
