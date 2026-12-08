import { expect, test } from './fixtures'

test('sample consultation -> verify dosage -> acknowledge remaining warning -> sign', async ({
  page,
  allowHttpError,
}) => {
  // First sign attempt intentionally triggers 400 UNVERIFIED_MEDICATIONS for Cough syrup.
  allowHttpError(400, /\/api\/visits\/[^/]+\/sign\/$/)

  await page.goto('/')

  // Ensure Doctor role is active and select Sita Gurung.
  await page.getByRole('radio', { name: 'Doctor role' }).click()
  await page.getByRole('navigation', { name: 'Patients' }).getByRole('button', { name: /Sita Gurung/ }).click()
  await expect(page.getByRole('heading', { name: 'Sita Gurung', level: 1 })).toBeVisible()

  const timeline = page.getByRole('region', { name: 'Visit timeline' })
  await expect(timeline).toBeVisible()
  const initialSignedCount = await timeline.getByText('Signed', { exact: true }).count()

  // Open workspace and run the incomplete-prescription sample.
  await page.getByRole('button', { name: 'Record consultation' }).click()
  await expect(page.getByRole('heading', { name: 'New consultation' })).toBeVisible()

  const sampleCard = page
    .locator('[data-slot="card"]')
    .filter({ hasText: 'Incomplete Prescription (Pediatric)' })
  await sampleCard.getByRole('button', { name: 'Use this sample' }).click()

  await expect(page.getByRole('heading', { name: 'Consultation review' })).toBeVisible()

  // Both medications are missing dosage details and must show Verify dosage badges.
  const verifyBadges = page.getByText('Verify dosage', { exact: true })
  await expect(verifyBadges).toHaveCount(2)

  // Highlight evidence span, complete Amoxicillin fields, and mark it verified.
  const amoxicillin = page.getByRole('article', { name: 'Amoxicillin' })
  await amoxicillin.getByRole('button', { name: 'Show quote' }).click()
  await expect(page.locator('mark')).toHaveText('Amoxicillin dine')
  await amoxicillin.getByLabel('Dose').fill('250mg')
  await amoxicillin.getByLabel('Frequency').fill('TDS')
  await amoxicillin.getByLabel('Duration').fill('5 days')
  await amoxicillin.getByRole('checkbox', { name: 'Mark verified' }).click()

  await expect(verifyBadges).toHaveCount(1)
  await expect(amoxicillin.getByText('Verified', { exact: true })).toBeVisible()

  // Attempt to sign: Cough syrup is still missing duration, so the acknowledge dialog opens.
  await page.getByRole('button', { name: 'Verify & sign note' }).click()

  const dialog = page.getByRole('dialog', { name: 'Unverified medication warnings' })
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('Cough syrup')
  await expect(dialog).toContainText('missing duration')

  await dialog.getByRole('button', { name: 'Sign with acknowledged warnings' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText(/Signed by doctor at/)).toBeVisible()

  // Return to timeline and verify the newly signed pediatric visit appears.
  await page.getByRole('button', { name: 'Close workspace' }).click()
  await expect(timeline.getByText('Signed', { exact: true })).toHaveCount(initialSignedCount + 1)

  const signedCard = timeline
    .locator('li')
    .filter({ hasText: 'Pediatric acute upper respiratory tract infection.' })
    .last()
  await expect(signedCard.getByText('Signed', { exact: true })).toBeVisible()
})
