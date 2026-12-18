import { expect, test } from '@playwright/test'

const backend = process.env.E2E_BACKEND_URL ?? 'http://127.0.0.1:8786'
const userId = '084b2804-5c45-461f-af6d-2dfb6b846247'
const space = {
  id: 'my-space',
  user_id: userId,
  subject_id: 'math',
  title: 'Лекции',
  is_public: false,
  created_at: '2026-01-01T10:00:00Z',
}

test('batch uploads report results and share the modal backdrop and page greeting rules', async ({
  page,
}, testInfo) => {
  let attempts = 0
  let duplicateChecks = 0
  let materials: object[] = []
  await page.addInitScript((id) => {
    localStorage.setItem(
      'studyhub-auth-session',
      JSON.stringify({
        access_token: 'batch-test-token',
        refresh_token: 'batch-test-refresh',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: { id, email: 'batch@example.test', user_metadata: {} },
      })
    )
    localStorage.setItem(`studyhub:user-name:${id}`, 'Иван')
  }, userId)

  await page.route(`${backend}/**`, async (route) => {
    const request = route.request()
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'authorization, content-type',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
    }
    if (request.method() === 'OPTIONS')
      return route.fulfill({ status: 204, headers })

    switch (new URL(request.url()).pathname) {
      case '/auth/me':
        return route.fulfill({
          headers,
          json: { user_id: userId, email: 'batch@example.test' },
        })
      case '/spaces':
        return route.fulfill({ headers, json: [space] })
      case '/api/v1/dashboard':
        return route.fulfill({
          headers,
          json: {
            spaces: [
              {
                ...space,
                subject_name: 'Математика',
                is_own: true,
                materials_count: materials.length,
                last_activity_at: space.created_at,
              },
            ],
            recent_materials: materials.map((material) => ({
              ...material,
              subject_name: 'Математика',
              added_at: space.created_at,
              authors: null,
              description: null,
              page_count: null,
              file_size_bytes: null,
            })),
          },
        })
      case '/spaces/my-space':
        return route.fulfill({
          headers,
          json: {
            ...space,
            materials: {
              items: materials,
              total: materials.length,
              limit: 50,
              offset: 0,
            },
            tests: [],
            space_summary: null,
          },
        })
      case '/api/v1/spaces/my-space/summary/jobs':
        expect(request.method()).toBe('POST')
        return route.fulfill({
          headers,
          status: 202,
          json: { id: 'summary-job', status: 'queued' },
        })
      case '/api/v1/jobs/summary-job':
        return route.fulfill({
          headers,
          json: {
            id: 'summary-job',
            status: 'failed',
            error: {
              http_status: 422,
              message: 'Не удалось извлечь текст. Загрузите более чёткий скан.',
            },
          },
        })
      case '/api/v1/spaces/my-space/tests/generate':
        expect(request.method()).toBe('POST')
        expect(request.postDataJSON()).toMatchObject({
          material_ids: ['material-0', 'material-1'],
          count: 15,
        })
        return route.fulfill({
          headers,
          status: 502,
          json: { detail: 'ML-сервис вернул ошибку генерации' },
        })
      case '/subjects':
        return route.fulfill({
          headers,
          json: [
            { id: 'math', name: 'Математика' },
            { id: 'chemistry', name: 'Химия' },
          ],
        })
      case '/materials':
        return route.fulfill({ headers, json: materials })
      case '/materials/upload-options':
        return route.fulfill({
          headers,
          json: {
            max_size_bytes: 20 * 1024 * 1024,
            allowed_extensions: ['pdf', 'docx', 'txt'],
          },
        })
      case '/materials/duplicates/check': {
        duplicateChecks++
        const isDuplicate =
          request.postData()?.includes('\r\n\r\npractice.txt\r\n') ?? false
        return route.fulfill({
          headers,
          json: {
            is_duplicate: isDuplicate,
            material: isDuplicate
              ? {
                  id: 'material-1',
                  space_id: space.id,
                  subject_id: space.subject_id,
                  title: 'practice.txt',
                  authors: null,
                }
              : null,
          },
        })
      }
      case '/spaces/my-space/materials': {
        const multipart = request.postData() ?? ''
        expect(request.method()).toBe('POST')
        expect(multipart).toContain('filename="practice.txt"')
        expect(multipart).toContain('\r\n\r\nPractice v2!\r\n')
        expect(multipart).toMatch(/name="title"\r?\n\r?\npractice\.txt/)
        expect(multipart).toMatch(/name="authors"\r?\n\r?\nНе указан/)
        expect(multipart).toMatch(/name="subject_id"\r?\n\r?\nchemistry/)
        return route.fulfill({
          headers,
          status: 201,
          json: { id: 'my-revised-material' },
        })
      }
      case '/api/v1/materials/upload': {
        const multipart = request.postData() ?? ''
        expect(request.method()).toBe('POST')
        expect(multipart).toMatch(/name="space_id"\r?\n\r?\nmy-space/)
        expect(multipart.match(/name="files"/g)).toHaveLength(2)
        expect(multipart).toContain('filename="lecture.txt"')
        expect(multipart).toContain('filename="practice.txt"')
        expect(await request.headerValue('authorization')).toBe(
          'Bearer batch-test-token'
        )
        if (attempts === 0)
          expect(multipart).toMatch(/name="is_public"\r?\n\r?\ntrue/)
        attempts++
        if (attempts === 1)
          return route.fulfill({
            headers,
            status: 503,
            json: { detail: 'Хранилище недоступно' },
          })
        if (attempts === 2)
          return route.fulfill({
            headers,
            status: 409,
            json: { detail: 'Файл с таким содержимым уже есть в каталоге' },
          })
        if (attempts === 4)
          return route.fulfill({
            headers,
            status: 409,
            json: { detail: 'В пачке есть файлы с одинаковым содержимым' },
          })
        materials = ['lecture', 'practice'].map((title, index) => ({
          id: `material-${index}`,
          title,
          space_id: space.id,
          subject_id: space.subject_id,
          user_id: userId,
          file_type: 'txt',
          is_public: false,
          created_at: space.created_at,
        }))
        return route.fulfill({ headers, status: 201, json: materials })
      }
      default:
        return route.fulfill({ headers, json: [] })
    }
  })

  await page.goto('/')
  const greeting = page.getByText(/^Привет, /)
  await expect(greeting).toBeVisible()
  await page
    .getByRole('complementary')
    .getByRole('button', { name: 'Загрузить материал', exact: true })
    .click()
  const upload = page.getByRole('dialog', { name: 'Загрузка материала' })
  await expect(upload.getByLabel('Название материала')).toHaveCount(0)
  await expect(upload.getByLabel('Автор(ы)')).toHaveCount(0)
  await expect(upload.locator('..')).toHaveCSS(
    'background-color',
    'rgba(0, 0, 0, 0.6)'
  )
  await expect(greeting).toBeHidden()
  const picker = upload.locator('input[type="file"]')
  await expect(picker).toBeEnabled()
  const file = (name: string) => ({
    name,
    mimeType: 'text/plain',
    buffer: Buffer.from(name),
  })
  await picker.setInputFiles(
    Array.from({ length: 6 }, (_, index) => file(`${index}.txt`))
  )
  await expect(
    page.getByText('За раз можно загрузить до 5 файлов')
  ).toBeVisible()
  await page
    .getByRole('button', { name: /Закрыть уведомление.*За раз/ })
    .click()
  await picker.setInputFiles([
    file('lecture.txt'),
    file('practice.txt'),
    file('extra.txt'),
  ])
  await upload.getByRole('button', { name: 'Убрать файл extra.txt' }).click()
  await upload.getByLabel('Целевое пространство').selectOption(space.id)
  const visibility = upload.getByRole('switch', {
    name: 'Публичность загружаемых файлов',
  })
  await expect(visibility).not.toBeChecked()
  await visibility.click()
  await expect(visibility).toBeChecked()
  const submit = upload.getByRole('button', {
    name: 'Загрузить файлы (2)',
    exact: true,
  })
  await submit.click()
  await expect(
    page.locator('[data-tone="error"]').getByText('Хранилище недоступно')
  ).toBeVisible()
  await expect(submit).toBeEnabled()
  await submit.click()
  await expect(
    page.locator('[data-tone="error"]').getByText('Файлы не загружены')
  ).toBeVisible()
  await expect(
    page
      .locator('[data-tone="error"]')
      .getByText(/Дубликат файла «practice\.txt»/)
  ).toBeVisible()
  await expect(
    page.locator('[data-tone="error"]').getByText(/lecture\.txt/)
  ).toHaveCount(0)
  await expect(submit).toBeEnabled()
  await submit.click()
  await expect(upload).toHaveCount(0)
  await expect(
    page.locator('[data-tone="success"]').getByText('Файлы загружены')
  ).toBeVisible()
  await expect(greeting).toBeVisible()
  await expect(page.getByText('2 файла', { exact: true })).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('workspace-toasts.png') })
  expect(attempts).toBe(3)

  await page.getByRole('button', { name: 'Пространства', exact: true }).click()
  await expect(greeting).toHaveCount(0)
  await page.getByRole('button', { name: 'Действия для Лекции' }).click()
  await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  const confirm = page.getByRole('dialog', { name: 'Удалить пространство?' })
  await expect(confirm).toBeVisible()
  expect(
    await confirm.evaluate(
      (element) => getComputedStyle(element, '::backdrop').backgroundColor
    )
  ).toBe('rgba(0, 0, 0, 0.6)')
  await confirm.getByRole('button', { name: 'Отмена' }).click()
  await expect(confirm).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'Открыть пространство: Лекции' })
  ).toBeVisible()

  await page.goto('/spaces/my-space')
  const activeCard = page.locator(
    'article[class*="activeCard"][data-format="txt"]'
  )
  await expect(activeCard.getByText('TXT', { exact: true })).toHaveCSS(
    'color',
    'rgba(156, 163, 175, 0.22)'
  )
  await expect(activeCard).toHaveCSS('border-top-color', 'rgb(107, 114, 128)')
  await activeCard.hover()
  await expect(activeCard).toHaveCSS('border-top-color', 'rgb(107, 114, 128)')

  await page
    .getByRole('button', { name: 'Загрузить материал', exact: true })
    .click()
  await expect(picker).toBeEnabled()
  await picker.setInputFiles([
    file('lecture.txt'),
    { ...file('practice.txt'), buffer: Buffer.from('lecture.txt') },
  ])
  await upload.getByLabel('Целевое пространство').selectOption(space.id)
  await submit.click()
  await expect(
    page
      .locator('[data-tone="error"]')
      .getByText(/Дубликаты файлов «lecture\.txt», «practice\.txt»/)
  ).toBeVisible()
  expect(duplicateChecks).toBe(2)

  await upload.getByRole('button', { name: 'Отмена', exact: true }).click()
  await page
    .getByRole('button', { name: 'Загрузить материал', exact: true })
    .click()
  await expect(picker).toBeEnabled()
  await upload.getByLabel('Целевое пространство').selectOption(space.id)
  let chooserCount = 0
  page.on('filechooser', () => {
    chooserCount++
  })
  await picker.setInputFiles(file('practice.txt'))
  await expect(
    page
      .locator('[data-tone="error"]')
      .getByText('Повторный файл загрузить нельзя')
  ).toBeVisible()
  expect(chooserCount).toBe(0)
  await expect(
    upload.getByRole('button', { name: 'Загрузить материал', exact: true })
  ).toBeDisabled()
  await expect(
    upload.getByText('Этот файл уже есть в выбранном пространстве.')
  ).toBeVisible()
  await expect(
    upload.getByText('«practice.txt» (Автор: Не указан)')
  ).toBeVisible()
  await expect(upload.getByLabel('Название материала')).toHaveCount(0)
  await expect(upload.getByLabel('Автор(ы)')).toHaveCount(0)
  for (const [width, height] of [
    [1920, 1080],
    [1440, 900],
    [1280, 800],
  ]) {
    await page.setViewportSize({ width, height })
    const box = await upload.boundingBox()
    expect(box).not.toBeNull()
    expect(box!.y + box!.height).toBeLessThan(height)
    await page.screenshot({ path: testInfo.outputPath(`upload-${width}.png`) })
  }
  const chooser = page.waitForEvent('filechooser')
  await upload.getByRole('button', { name: 'Выбрать другой файл' }).click()
  const pickerForReplacement = await chooser
  expect(pickerForReplacement.isMultiple()).toBe(false)
  await pickerForReplacement.setFiles({
    ...file('practice.txt'),
    buffer: Buffer.from('Practice v2!'),
  })
  await expect(
    upload.getByText('Этот файл уже есть в выбранном пространстве.')
  ).toHaveCount(0)
  await expect(
    upload
      .getByRole('list', { name: 'Выбранные файлы' })
      .getByText('practice.txt', { exact: true })
  ).toBeVisible()
  await expect(upload.getByLabel('Название материала')).toHaveCount(0)
  await expect(upload.getByLabel('Автор(ы)')).toHaveCount(0)
  await expect(upload.getByLabel('Предмет / Раздел')).toHaveValue('math')
  const targetSpace = upload.getByLabel('Целевое пространство')
  await expect(targetSpace).toHaveCSS('color', 'rgb(196, 162, 255)')
  await expect(targetSpace.locator('..').locator('svg')).toHaveCount(2)
  await expect(
    upload.getByLabel('Предмет / Раздел').locator('..').locator('svg')
  ).toHaveCount(1)
  await upload.getByLabel('Предмет / Раздел').selectOption('chemistry')
  await expect(
    upload.getByRole('button', { name: 'Загрузить материал', exact: true })
  ).toBeEnabled()
  for (const [width, height] of [
    [1920, 1080],
    [1440, 900],
    [1280, 800],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(upload).toBeInViewport({ ratio: 0.99 })
    await page.screenshot({
      path: testInfo.outputPath(`upload-single-${width}.png`),
    })
  }
  await upload
    .getByRole('button', { name: 'Загрузить материал', exact: true })
    .click()
  await expect(upload).toHaveCount(0)
  await expect(
    page.getByText('Материал успешно добавлен в пространство «Лекции»', {
      exact: true,
    })
  ).toBeVisible()

  await page.goto('/spaces/my-space')
  const generateSummary = page.getByRole('button', {
    name: 'Сгенерировать выжимку',
    exact: true,
  })
  await generateSummary.click()
  const summaryStarted = page
    .locator('[data-tone="info"]')
    .filter({ hasText: 'Генерация ИИ-выжимки запущена' })
  await expect(summaryStarted).toBeVisible()
  await summaryStarted
    .getByRole('button', { name: /Закрыть уведомление/ })
    .click()
  await expect(
    page
      .locator('[data-tone="error"]')
      .filter({ hasText: 'Не удалось сформировать выжимку' })
  ).toContainText('Не удалось извлечь текст. Загрузите более чёткий скан.')
  await expect(generateSummary).toBeEnabled()

  await page
    .getByRole('button', { name: '+ Сгенерировать тест', exact: true })
    .click()
  const testDialog = page.getByRole('dialog', { name: 'Генерация теста' })
  await expect(
    testDialog.getByRole('button', { name: 'Закрыть окно' })
  ).toHaveCSS('width', '37px')
  const generateTest = testDialog.getByRole('button', {
    name: 'Сгенерировать тест',
    exact: true,
  })
  await generateTest.click()
  await expect(
    page
      .locator('[data-tone="info"]')
      .filter({ hasText: 'Генерация теста запущена' })
  ).toBeVisible()
  await expect(
    page
      .locator('[data-tone="error"]')
      .filter({ hasText: 'Не удалось сгенерировать тест' })
  ).toContainText('ML-сервис вернул ошибку генерации')
  await expect(generateTest).toBeEnabled()
})
