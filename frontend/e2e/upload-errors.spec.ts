import { expect, test } from './fixtures'

test('denied microphone permission shows recovery card with sample clips', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: () =>
          Promise.reject(new DOMException('Microphone permission denied', 'NotAllowedError')),
      },
    })
  })

  await page.goto('/')
  await page.getByRole('button', { name: 'Record consultation' }).click()
  await page.getByRole('button', { name: 'Start recording' }).click()

  await expect(page.getByText('Microphone unavailable')).toBeVisible()
  await expect(page.getByText(/Microphone access was blocked in your browser/)).toBeVisible()
  await expect(page.getByText('Use a pre-loaded Nepali-English sample instead')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Use this sample' })).toHaveCount(3)
})

test('route-mocked 413 response displays ApiError detail toast', async ({
  page,
  allowHttpError,
}) => {
  const detail = 'Audio file exceeds the 10 MB upload limit.'
  allowHttpError(413, /\/api\/consultations\/process\/$/)

  await page.route('**/api/consultations/process/', async (route) => {
    await route.fulfill({
      status: 413,
      contentType: 'application/json',
      body: JSON.stringify({
        code: 'AUDIO_TOO_LARGE',
        detail,
      }),
    })
  })

  await page.goto('/')
  await page.getByRole('button', { name: 'Record consultation' }).click()

  const sampleCard = page
    .locator('[data-slot="card"]')
    .filter({ hasText: 'Acute Febrile Illness' })
  await sampleCard.getByRole('button', { name: 'Use this sample' }).click()

  await expect(page.getByText(detail)).toBeVisible()
})
