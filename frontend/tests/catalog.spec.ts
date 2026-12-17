import { expect, test } from '@playwright/test'

const backend = process.env.E2E_BACKEND_URL ?? 'http://127.0.0.1:8786'
const userId = '084b2804-5c45-461f-af6d-2dfb6b846247'
const subject = { id: 'physics', name: 'Физика' }
const date = '2026-12-01T10:00:00Z'
const space = {
  id: 'physics-space',
  title: 'Квантовая физика',
  subject_id: subject.id,
  user_id: userId,
  is_public: true,
  created_at: date,
}
const materials = Array.from({ length: 62 }, (_, index) => ({
  id: `file-${index + 1}`,
  space_id: index === 61 ? 'source-space' : space.id,
  subject_id: subject.id,
  subject_name: subject.name,
  user_id: userId,
  title: `Лекция ${index + 1}`,
  file_type: 'txt',
  is_public: true,
  created_at: date,
  added_at: date,
  additions_count: 0,
}))

test('catalog keeps the table outline on the header and loads every public page of a space', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.addInitScript((id) => {
    localStorage.setItem(
      'studyhub-auth-session',
      JSON.stringify({
        access_token: 'catalog-test-token',
        refresh_token: 'catalog-test-refresh',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: { id, email: 'catalog@example.test', user_metadata: {} },
      })
    )
  }, userId)

  const offsets: number[] = []
  const listRequests: string[] = []
  await page.route(`${backend}/**`, async (route) => {
    const url = new URL(route.request().url())
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'authorization',
    }

    if (route.request().method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers })
    }

    switch (url.pathname) {
      case '/api/v1/dashboard':
        return route.fulfill({
          headers,
          json: {
            spaces: [],
            recent_materials: [{ ...materials[0], is_public: false }],
          },
        })
      case '/spaces':
      case '/spaces/public':
        listRequests.push(url.pathname)
        return route.fulfill({ headers, json: [space] })
      case '/subjects':
        listRequests.push(url.pathname)
        return route.fulfill({ headers, json: [subject] })
      case '/materials':
        listRequests.push(url.pathname + url.search)
        return route.fulfill({ headers, json: materials })
      case '/materials/upload-options':
        listRequests.push(url.pathname)
        return route.fulfill({
          headers,
          json: {
            max_size_bytes: 20 * 1024 * 1024,
            allowed_extensions: ['txt'],
          },
        })
      case '/materials/duplicates/check':
        return route.fulfill({
          headers,
          json: { is_duplicate: false, material: null },
        })
      case '/api/v1/materials': {
        expect(url.searchParams.get('space_id')).toBe(space.id)
        const offset = Number(url.searchParams.get('offset'))
        const limit = Number(url.searchParams.get('limit'))
        offsets.push(offset)
        return route.fulfill({
          headers,
          json: {
            items: materials.slice(offset, offset + limit),
            total: materials.length,
            offset,
            limit,
          },
        })
      }
      default:
        return route.fulfill({ headers, json: [] })
    }
  })

  const logo = page.getByRole('button', { name: 'STUDHUB — главная' })
  const badgeColor = (element: Element) => {
    const { color, backgroundColor } = getComputedStyle(element)
    return { color, backgroundColor }
  }
  await page.goto('/')
  const homeBadge = page.locator('main [data-format="txt"]')
  await expect(homeBadge).toBeVisible()
  const color = await homeBadge.evaluate(badgeColor)
  const homeLogoBounds = await logo.boundingBox()

  await page.goto(`/catalog?space_id=${space.id}`)
  await expect(
    page.getByRole('heading', { name: /Публичные материалы пространства/ })
  ).toBeVisible()
  const badges = page.locator('main [data-format="txt"]')
  await expect(badges.first()).toBeVisible()
  expect(await badges.first().evaluate(badgeColor)).toEqual(color)
  expect(await logo.boundingBox()).toEqual(homeLogoBounds)

  const header = page.getByText('ФОРМАТ', { exact: true }).locator('..')
  await expect(header).toHaveCSS('border-top-width', '1px')
  await expect(header).toHaveCSS('border-radius', '9px')
  await expect(header.locator('..')).toHaveCSS('border-top-width', '0px')
  await page.screenshot({ path: testInfo.outputPath('catalog-1920x1080.png') })

  await expect(async () => {
    await badges.last().scrollIntoViewIfNeeded()
    await expect(badges).toHaveCount(62, { timeout: 500 })
  }).toPass({ timeout: 10000 })
  await expect(
    page.getByRole('button', { name: 'Лекция 62', exact: true })
  ).toBeVisible()
  expect(offsets).toEqual([0, 30, 60])

  await page.getByRole('button', { name: 'Пространства', exact: true }).click()
  const spaceCard = page.getByRole('button', {
    name: `Открыть пространство: ${space.title}`,
  })
  await expect(spaceCard.locator('..')).toContainText('62 файла')

  const openUpload = page.getByRole('button', {
    name: 'Загрузить материал',
    exact: true,
  })
  const upload = page.getByRole('dialog', { name: 'Загрузка материалов' })
  for (let attempt = 0; attempt < 2; attempt++) {
    await openUpload.click()
    await expect(upload.locator('select').first()).toContainText(space.title)
    const author = upload.getByLabel('Автор(ы)', { exact: true })
    const title = upload.getByLabel('Название материала', { exact: true })
    const fileInput = upload.locator('input[type=file]')
    await expect(author).toHaveValue('Не указан')
    await expect(title).toHaveValue('')
    await fileInput.setInputFiles({
      name: 'lecture.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Synthetic lecture'),
    })
    await expect(title).toHaveValue('lecture.txt')
    await expect(author).toHaveValue('Не указан')
    await author.fill('Тестовый автор')
    await upload.getByRole('button', { name: 'Отмена', exact: true }).click()
    await expect(upload).toHaveCount(0)
  }
  await page.goBack()
  await expect(badges.first()).toBeVisible()
  expect(offsets).toEqual([0, 30, 60])
  expect(listRequests.sort()).toEqual(
    [
      `/materials?space_id=${space.id}`,
      '/materials/upload-options',
      '/spaces',
      '/spaces/public',
      '/subjects',
    ].sort()
  )
})
