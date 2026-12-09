import { expect, test } from './fixtures'

test('dark mode toggle persists across reload', async ({ page }) => {
  await page.goto('/')

  const root = page.locator('html')
  await expect(root).not.toHaveClass(/\bdark\b/)

  await page.getByRole('button', { name: 'Switch to dark mode' }).click()
  await expect(root).toHaveClass(/\bdark\b/)

  await page.reload()
  await expect(root).toHaveClass(/\bdark\b/)

  await page.getByRole('button', { name: 'Switch to light mode' }).click()
  await expect(root).not.toHaveClass(/\bdark\b/)
})

test('doctor edits patient, reopens signed visit, and deletes visit & temporary patient with confirmation', async ({
  page,
}) => {
  await page.goto('/')

  await page.getByRole('radio', { name: 'Doctor role' }).click()
  const sidebarNav = page.getByRole('navigation', { name: 'Patients' })
  await sidebarNav.getByRole('button', { name: /Sita Gurung/ }).click()
  await expect(page.getByRole('heading', { name: 'Sita Gurung', level: 1 })).toBeVisible()

  // Edit patient with explicit review confirmation.
  await page.getByRole('button', { name: 'Edit patient' }).click()
  const editDialog = page.getByRole('dialog', { name: 'Edit patient details' })
  await editDialog.getByLabel('Full name').fill('Sita Gurung-Shrestha')
  await editDialog.getByRole('button', { name: 'Review changes' }).click()

  const confirmEditDialog = page.getByRole('dialog', { name: 'Confirm patient changes?' })
  await expect(confirmEditDialog).toBeVisible()
  await confirmEditDialog.getByRole('button', { name: 'Confirm changes' }).click()
  await expect(confirmEditDialog).toBeHidden()
  await expect(
    page.getByRole('heading', { name: 'Sita Gurung-Shrestha', level: 1 }),
  ).toBeVisible()

  // Reopen a signed visit with confirmation and verify it unlocks into Draft status.
  const timeline = page.getByRole('region', { name: 'Visit timeline' })
  const signedCard = timeline.locator('li').filter({ hasText: 'Signed' }).first()
  await signedCard.getByRole('button', { name: 'Edit signed note' }).click()

  const reopenDialog = page.getByRole('dialog', { name: 'Reopen signed note for editing?' })
  await expect(reopenDialog).toBeVisible()
  await reopenDialog.getByRole('button', { name: 'Reopen note' }).click()

  await expect(page.getByRole('heading', { name: 'Consultation review' })).toBeVisible()
  await expect(page.getByLabel('Assessment')).not.toHaveAttribute('readonly', '')

  // Delete the reopened visit from the workspace header with confirmation.
  await page.getByRole('button', { name: 'Delete visit' }).click()
  const deleteVisitDialog = page.getByRole('dialog', { name: 'Delete draft visit?' })
  await expect(deleteVisitDialog).toBeVisible()
  await deleteVisitDialog.getByRole('button', { name: 'Delete visit' }).click()
  await expect(page.getByRole('heading', { name: 'Consultation review' })).toBeHidden()

  // Add a temporary patient, then delete them with confirmation.
  await page.getByRole('button', { name: 'Add patient' }).click()
  const createDialog = page.getByRole('dialog', { name: 'Add synthetic patient' })
  await createDialog.getByLabel('Full name').fill('Temp Test Patient')
  await createDialog.getByLabel('Age').fill('30')
  await createDialog.getByRole('button', { name: 'Create patient' }).click()
  await expect(
    page.getByRole('heading', { name: 'Temp Test Patient', level: 1 }),
  ).toBeVisible()

  await page.getByRole('button', { name: 'Delete patient' }).click()
  const deletePatientDialog = page.getByRole('dialog', { name: 'Delete Temp Test Patient?' })
  await expect(deletePatientDialog).toBeVisible()
  await deletePatientDialog.getByRole('button', { name: 'Delete patient' }).click()

  await expect(sidebarNav.getByRole('button', { name: /Temp Test Patient/ })).toHaveCount(0)
})

test('browser back and forward navigate across patients and consultation views', async ({
  page,
}) => {
  await page.goto('/')

  const sidebarNav = page.getByRole('navigation', { name: 'Patients' })
  await sidebarNav.getByRole('button', { name: /Kamala Adhikari/ }).click()
  await expect(page.getByRole('heading', { name: 'Kamala Adhikari', level: 1 })).toBeVisible()

  await sidebarNav.getByRole('button', { name: /Ram Bahadur Thapa/ }).click()
  await expect(page.getByRole('heading', { name: 'Ram Bahadur Thapa', level: 1 })).toBeVisible()

  await page.getByRole('button', { name: 'Record consultation' }).click()
  await expect(page.getByRole('heading', { name: 'New consultation' })).toBeVisible()
  expect(page.url()).toContain('view=new')

  // Back -> Ram timeline -> Back -> Kamala timeline
  await page.goBack()
  await expect(page.getByRole('region', { name: 'Visit timeline' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Ram Bahadur Thapa', level: 1 })).toBeVisible()

  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Kamala Adhikari', level: 1 })).toBeVisible()

  // Forward -> Ram timeline -> Forward -> New consultation
  await page.goForward()
  await expect(page.getByRole('heading', { name: 'Ram Bahadur Thapa', level: 1 })).toBeVisible()

  await page.goForward()
  await expect(page.getByRole('heading', { name: 'New consultation' })).toBeVisible()

  // Open an existing visit -> Back -> timeline -> Forward -> Consultation review
  await sidebarNav.getByRole('button', { name: /Sita Gurung/ }).click()
  await expect(page.getByRole('region', { name: 'Visit timeline' })).toBeVisible()
  await page.getByRole('button', { name: 'View note' }).first().click()
  await expect(page.getByRole('heading', { name: 'Consultation review' })).toBeVisible()
  expect(page.url()).toContain('visit=')

  await page.goBack()
  await expect(page.getByRole('region', { name: 'Visit timeline' })).toBeVisible()

  await page.goForward()
  await expect(page.getByRole('heading', { name: 'Consultation review' })).toBeVisible()
})
