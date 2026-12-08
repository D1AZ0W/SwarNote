import { expect, test } from './fixtures'

test('nurse sees read-only medications, no sign button, and can save a draft', async ({ page }) => {
  await page.goto('/')

  // Switch to Nurse role.
  const nurseToggle = page.getByRole('radio', { name: 'Nurse role' })
  await nurseToggle.click()
  await expect(nurseToggle).toHaveAttribute('data-state', 'on')

  // Select Kamala Adhikari and run a sample consultation.
  await page
    .getByRole('navigation', { name: 'Patients' })
    .getByRole('button', { name: /Kamala Adhikari/ })
    .click()
  await expect(page.getByRole('heading', { name: 'Kamala Adhikari', level: 1 })).toBeVisible()

  await page.getByRole('button', { name: 'Record consultation' }).click()

  const sampleCard = page
    .locator('[data-slot="card"]')
    .filter({ hasText: 'Acute Febrile Illness' })
  await sampleCard.getByRole('button', { name: 'Use this sample' }).click()

  await expect(page.getByRole('heading', { name: 'Consultation review' })).toBeVisible()

  // Nurse cannot sign and cannot edit or verify medications.
  await expect(page.getByRole('button', { name: 'Verify & sign note' })).toHaveCount(0)
  await expect(page.getByText('Doctor reviews medications')).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Mark verified' })).toHaveCount(0)

  const azithromycin = page.getByRole('article', { name: 'Azithromycin' })
  await expect(azithromycin.getByLabel('Dose')).toHaveAttribute('readonly', '')
  await expect(azithromycin.getByLabel('Frequency')).toHaveAttribute('readonly', '')
  await expect(azithromycin.getByLabel('Duration')).toHaveAttribute('readonly', '')

  // Nurse can edit SOAP and save a draft (both initial POST and subsequent PATCH).
  const planField = page.getByLabel('Plan')
  await planField.fill('Encourage oral fluids and monitor fever every 4 hours.')
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect(page.getByText('Draft saved.')).toBeVisible()

  await planField.fill('Encourage oral fluids, tepid sponging, and review with doctor.')
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect(page.getByText('Draft saved.').first()).toBeVisible()

  await page.getByRole('button', { name: 'Close workspace' }).click()
  const timeline = page.getByRole('region', { name: 'Visit timeline' })
  const savedCard = timeline
    .locator('li')
    .filter({ hasText: 'Encourage oral fluids, tepid sponging, and review with doctor.' })
    .last()
  await expect(savedCard.getByText('Draft', { exact: true })).toBeVisible()
  await expect(savedCard.getByText('Created by nurse')).toBeVisible()
})
