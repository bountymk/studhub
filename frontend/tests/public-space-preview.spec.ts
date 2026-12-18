import { expect, test } from '@playwright/test'

const backend = process.env.E2E_BACKEND_URL ?? 'http://127.0.0.1:8786'
const userId = '084b2804-5c45-461f-af6d-2dfb6b846247'
const createdAt = '2026-12-01T10:00:00Z'
const space = {
  id: 'public-space',
  user_id: 'author',
  subject_id: 'math',
  title: 'Высшая математика',
  is_public: true,
  created_at: createdAt,
}
const destination = {
  ...space,
  id: 'my-space',
  user_id: userId,
  is_public: false,
  title: 'Мои конспекты',
}
const summaryDestination = {
  ...destination,
  id: 'my-second-space',
  title: 'Конспекты к экзамену',
}
const files = Array.from({ length: 12 }, (_, index) => {
  const format = ['pdf', 'docx'][index] ?? 'txt'
  return {
    id: `file-${index + 1}`,
    space_id: space.id,
    subject_id: space.subject_id,
    user_id: space.user_id,
    title: `Лекция ${index + 1}.${format}`,
    file_type: format,
    file_url: `/materials/file-${index + 1}/file`,
    is_public: true,
    created_at: createdAt,
    additions_count: 0,
  }
})

const desktopBounds = { x: 480, y: 150, width: 960, height: 780 }

function tagColors(element: Element) {
  const { color, backgroundColor, borderTopColor } = getComputedStyle(element)
  return { color, backgroundColor, borderTopColor }
}

test('public space preview paginates API materials and supports file preview, copying and subscribing', async ({
  page,
}, testInfo) => {
  let subscribed = false
  let failSubscription = true
  let failNextPage = true
  let emptyPreview = false
  let summaryUploaded = false
  const offsets: number[] = []
  await page.addInitScript((id) => {
    localStorage.setItem(
      'studyhub-auth-session',
      JSON.stringify({
        access_token: 'preview-test-token',
        refresh_token: 'preview-test-refresh',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: { id, email: 'preview@example.test', user_metadata: {} },
      })
    )
  }, userId)

  await page.route(`${backend}/**`, async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'authorization, content-type',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
    }
    if (request.method() === 'OPTIONS')
      return route.fulfill({ status: 204, headers })
    switch (url.pathname) {
      case '/subjects':
        return route.fulfill({
          headers,
          json: [{ id: 'math', name: 'Математика' }],
        })
      case '/spaces':
        return route.fulfill({
          headers,
          json: [destination, summaryDestination],
        })
      case '/spaces/public':
        return route.fulfill({ headers, json: [space] })
      case '/spaces/subscribed':
        return route.fulfill({ headers, json: subscribed ? [space] : [] })
      case '/api/v1/materials':
        return route.fulfill({
          headers,
          json: { items: files.slice(0, 3), total: 3 },
        })
      case '/api/v1/spaces/public/public-space/preview': {
        const offset = Number(url.searchParams.get('offset'))
        offsets.push(offset)
        expect(await request.headerValue('authorization')).toBe(
          'Bearer preview-test-token'
        )
        if (offset > 0 && failNextPage) {
          failNextPage = false
          return route.fulfill({ headers, status: 503, json: {} })
        }
        if (emptyPreview) {
          return route.fulfill({
            headers,
            json: {
              ...space,
              materials: { items: [], total: 0, limit: 10, offset: 0 },
              summary_status: 'not_generated',
              space_summary: null,
              tests: [],
            },
          })
        }
        return route.fulfill({
          headers,
          json: {
            ...space,
            materials: {
              items: files.slice(offset, offset + 10),
              limit: 10,
              total: files.length,
              offset,
            },
            summary_status: 'outdated',
            space_summary: null,
            summaries: [
              {
                id: 'first-summary',
                material_id: 'file-1',
                content: 'Подробный конспект семестра',
              },
              {
                id: 'second-summary',
                material_id: 'file-2',
                content: 'Краткая выжимка по темам лекций',
              },
            ],
            tests: ['Вводная тема', 'Волновые свойства', 'Квантование'].map(
              (topic, index) => ({
                id: `test-${index + 1}`,
                title: `Тест: ${topic}`,
                questions_count: 10 + index,
              })
            ),
          },
        })
      }
      case '/api/v1/catalog/materials/file-12/preview':
        return route.fulfill({
          headers,
          contentType: 'text/plain',
          body: 'Содержимое последней лекции',
        })
      case '/api/v1/tests/test-1/copy':
        expect(request.method()).toBe('POST')
        expect(request.postDataJSON()).toEqual({ space_id: destination.id })
        return route.fulfill({ headers, status: 201, json: {} })
      case '/spaces/my-second-space/materials':
        expect(request.method()).toBe('POST')
        expect(request.postDataBuffer()?.toString('utf8')).toContain(
          'Подробный конспект семестра\n\nКопия сохранена в пространстве /spaces/my-second-space'
        )
        if (summaryUploaded) {
          return route.fulfill({ headers, status: 409, json: {} })
        }
        summaryUploaded = true
        return route.fulfill({ headers, status: 201, json: {} })
      case '/spaces/public-space/subscription':
        expect(request.method()).toBe('POST')
        if (failSubscription) {
          failSubscription = false
          return route.fulfill({
            headers,
            status: 503,
            json: { detail: 'Попробуйте ещё раз' },
          })
        }
        subscribed = true
        return route.fulfill({ headers, status: 201, json: {} })
      default:
        return route.fulfill({ headers, json: [] })
    }
  })

  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.goto('/catalog?space_id=public-space&preview=space')
  const dialog = page.getByRole('dialog', {
    name: `Предпросмотр: ${space.title}`,
  })
  const add = dialog.getByRole('button', {
    name: 'Добавить пространство',
  })
  const next = dialog.getByRole('button', { name: 'Следующие файлы' })
  const previous = dialog.getByRole('button', { name: 'Предыдущие файлы' })

  await expect(
    dialog.getByRole('heading', { name: 'Прикреплённые файлы (12)' })
  ).toBeVisible()
  await expect(dialog.getByText('Общая выжимка устарела')).toBeVisible()
  await expect(
    dialog.getByRole('heading', { name: 'Тесты для тренировки (3)' })
  ).toBeVisible()
  await expect(dialog.locator('..')).toHaveCSS(
    'background-color',
    'rgba(0, 0, 0, 0.6)'
  )
  expect(await dialog.boundingBox()).toEqual(desktopBounds)
  const subject = '[data-subject="math"]'
  await expect(page.locator(`main span${subject}`).first()).toBeVisible()
  const subjectTag = dialog.locator(subject).filter({ hasText: /^Математика$/ })
  const spaceIcon = dialog.locator(subject).filter({ has: page.locator('svg') })
  await expect(spaceIcon.locator('svg.lucide-percent')).toBeVisible()
  await expect(
    page
      .getByRole('button', { name: space.title })
      .first()
      .locator('svg.lucide-percent')
  ).toBeVisible()
  const subjectColors = await subjectTag.evaluate(tagColors)
  await expect(subjectTag.locator('svg')).toHaveCount(0)
  await expect(dialog.getByText(space.title, { exact: true })).toHaveCSS(
    'color',
    subjectColors.color
  )
  expect(subjectColors).toEqual(
    await page.locator(`main span${subject}`).first().evaluate(tagColors)
  )
  await expect(spaceIcon).toHaveCSS('color', subjectColors.color)
  await expect(spaceIcon).toHaveCSS(
    'background-color',
    subjectColors.backgroundColor
  )
  for (const format of ['pdf', 'docx', 'txt']) {
    const tag = `[data-format="${format}"]`
    const colorAttributes = (element: Element) => {
      const { color, backgroundColor } = getComputedStyle(element)
      return { color, backgroundColor }
    }
    expect(await dialog.locator(tag).evaluate(colorAttributes)).toEqual(
      await page.locator(`main button${tag}`).evaluate(colorAttributes)
    )
  }
  await page.screenshot({
    path: testInfo.outputPath('public-space-catalog.png'),
  })

  await next.click()
  await next.click()
  await next.click()
  await expect(dialog.getByRole('alert')).toContainText(
    'Не удалось загрузить следующие файлы'
  )
  await expect(
    dialog.getByRole('button', { name: /Лекция 7\.txt/ })
  ).toBeVisible()
  await next.click()
  expect(offsets).toEqual([0, 10, 10])
  await expect(next).toBeDisabled()
  await dialog.getByRole('button', { name: /Лекция 12\.txt/ }).click()
  const material = page.getByRole('dialog', { name: /Предпросмотр материала/ })
  await expect(material.getByText('Содержимое последней лекции')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(material).toHaveCount(0)
  await expect(dialog).toBeVisible()
  await previous.click()
  await expect(
    dialog.getByRole('button', { name: /Лекция 7\.txt/ })
  ).toBeVisible()

  const copyTestButton = dialog
    .getByRole('button', { name: 'Скопировать тест' })
    .first()
  const picker = dialog.getByRole('group', { name: 'Личные пространства' })
  const testRow = dialog
    .getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: 'Скопировать тест' }) })
    .first()
  const rowBefore = await testRow.boundingBox()
  await copyTestButton.click()
  await expect(picker).toBeVisible()
  expect(await testRow.boundingBox()).toEqual(rowBefore)
  await page.keyboard.press('Escape')
  await expect(picker).toHaveCount(0)
  await expect(copyTestButton).toBeFocused()
  await expect(dialog).toBeVisible()
  await copyTestButton.click()
  await picker.getByRole('button', { name: destination.title }).click()
  const copied = page
    .locator('[data-tone="success"]')
    .filter({ hasText: 'Тест скопирован в ваше пространство' })
  await expect(copied.getByText(destination.title)).toBeVisible()

  const copySummaryButton = dialog
    .getByRole('button', { name: 'Скопировать себе' })
    .first()
  await copySummaryButton.click()
  await expect(picker.getByRole('button')).toHaveCount(2)
  await picker.getByRole('button', { name: summaryDestination.title }).click()
  await expect(
    page
      .locator('[data-tone="success"]')
      .filter({ hasText: 'Выжимка скопирована в ваше пространство' })
  ).toContainText(summaryDestination.title)
  expect(summaryUploaded).toBe(true)
  await expect(picker).toHaveCount(0)
  await copySummaryButton.click()
  await picker.getByRole('button', { name: summaryDestination.title }).click()
  const duplicate = page
    .locator('[data-tone="warning"]')
    .filter({ hasText: 'Выжимка уже есть в этом пространстве' })
  await expect(duplicate).toContainText(summaryDestination.title)
  await page.keyboard.press('Escape')
  await add.click()
  await expect(page.getByText('Не удалось добавить пространство')).toBeVisible()
  await expect(add).toBeEnabled()
  await add.click()
  await expect(
    page.getByText('Пространство добавлено', { exact: true }).last()
  ).toBeVisible()
  await expect(add).toHaveCount(0)
  expect(subscribed).toBe(true)

  await page.setViewportSize({ width: 390, height: 720 })
  await expect(dialog).toBeVisible()
  expect(await dialog.boundingBox()).toEqual({
    x: 24,
    y: 24,
    width: 342,
    height: 672,
  })
  expect(await dialog.evaluate((element) => element.scrollWidth)).toBe(
    await dialog.evaluate((element) => element.clientWidth)
  )
  await page.screenshot({
    path: testInfo.outputPath('public-space-mobile.png'),
  })
  await dialog.getByRole('button', { name: 'Закрыть', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page).not.toHaveURL(/preview=space/)

  subscribed = false
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page
    .getByRole('button', { name: 'Добавить материал в пространство' })
    .first()
    .click()
  await expect(
    page
      .getByRole('form', { name: 'Добавить в пространство' })
      .locator('label', { hasText: destination.title })
      .locator('[data-subject="math"] svg')
  ).toBeVisible()
  await page.goto('/spaces')
  await page
    .getByRole('button', { name: 'Добавить публичное пространство' })
    .click()
  const chooser = page.getByRole('dialog', {
    name: 'Добавление публичного пространства',
  })
  const openPreview = chooser.getByRole('button', {
    name: `Предпросмотр пространства ${space.title}`,
  })
  await openPreview.click()
  await expect(chooser).toBeHidden()
  await expect(dialog.getByRole('button', { name: 'Назад' })).toBeFocused()
  expect(await dialog.boundingBox()).toEqual(desktopBounds)
  await expect(
    dialog.getByRole('heading', { name: 'Прикреплённые файлы (12)' })
  ).toBeVisible()
  await page.screenshot({
    path: testInfo.outputPath('public-space-desktop.png'),
  })
  await dialog.getByRole('button', { name: 'Назад' }).click()
  await expect(chooser).toBeVisible()
  await openPreview.click()
  await dialog
    .getByRole('button', { name: 'Закрыть предпросмотр пространства' })
    .click()
  await expect(chooser).toHaveCount(0)
  await expect(dialog).toHaveCount(0)

  emptyPreview = true
  await page.goto('/catalog?space_id=public-space&preview=space')
  const summaryStatus = dialog.getByText('Общая выжимка ещё не создана')
  const emptyTests = dialog.getByText('Готовых тестов пока нет', {
    exact: true,
  })
  await expect(summaryStatus).toBeVisible()
  await expect(emptyTests).toBeVisible()
  for (const property of ['color', 'font-size', 'margin-bottom']) {
    const value = await summaryStatus.evaluate(
      (element, css) => getComputedStyle(element).getPropertyValue(css),
      property
    )
    await expect(emptyTests).toHaveCSS(property, value)
  }
})
