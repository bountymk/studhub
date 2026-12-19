import {
  expect,
  test,
  type Page,
  type APIRequestContext,
} from '@playwright/test'
import { readFile } from 'node:fs/promises'

const backend = process.env.E2E_BACKEND_URL ?? 'http://127.0.0.1:8786'

test('public preview shows saved content, copies tests and opens subscriptions read only', async ({
  page,
  request,
}) => {
  const auth = await login(page, request)
  const author = await (
    await request.get(`${backend}/__test__/session?other_user=true`)
  ).json()
  const headers = { Authorization: `Bearer ${author.access_token}` }
  const destination = await createSpace(
    request,
    auth.access_token,
    'Копии публичных тестов E2E'
  )
  const source = await createSpace(
    request,
    author.access_token,
    'Открытые лекции E2E предпросмотр',
    true
  )
  const material = await uploadForDetails(
    request,
    author.access_token,
    source.id,
    'Открытый конспект'
  )
  const summary = await request.post(
    `${backend}/api/v1/spaces/${source.id}/summary/generate`,
    { headers }
  )
  expect(summary.status()).toBe(200)
  const generated = await request.post(
    `${backend}/api/v1/spaces/${source.id}/tests/generate`,
    {
      headers,
      data: {
        material_ids: [material.id],
        types: ['single'],
        count: 5,
        difficulty: 'easy',
      },
    }
  )
  expect(generated.status()).toBe(200)
  const originalTest = await generated.json()
  const forbiddenOwnerDetails = await request.get(
    `${backend}/spaces/${source.id}`,
    {
      headers: { Authorization: `Bearer ${auth.access_token}` },
    }
  )
  expect(forbiddenOwnerDetails.status()).toBe(404)

  const previewResponse = page.waitForResponse((response) =>
    response.url().endsWith(`/api/v1/spaces/public/${source.id}/preview`)
  )
  await page.goto(`/catalog?space_id=${source.id}&preview=space`)
  expect((await previewResponse).status()).toBe(200)
  const preview = page.getByRole('dialog', {
    name: `Предпросмотр: ${source.title}`,
    exact: true,
  })
  await expect(preview).toBeVisible()
  await expect(
    preview.getByRole('button', { name: /Открытый конспект/ })
  ).toBeVisible()
  await expect(
    preview.getByText('Общая выжимка готова', { exact: true })
  ).toHaveCount(0)
  await preview.getByText('Общая выжимка пространства', { exact: true }).click()
  await expect(preview.getByText(/Важный тезис/)).toBeVisible()
  await preview
    .getByRole('button', { name: 'Скопировать тест', exact: true })
    .click()
  const copied = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/tests/${originalTest.id}/copy`) &&
      response.request().method() === 'POST'
  )
  await preview
    .getByRole('button', { name: destination.title, exact: true })
    .click()
  expect((await copied).status()).toBe(201)
  await expect(
    page.getByText('Тест скопирован в ваше пространство', { exact: true })
  ).toBeVisible()
  await preview.getByRole('link', { name: /Generated test/ }).click()
  await expect(page).toHaveURL(new RegExp(`/tests/${originalTest.id}$`))
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    source.title
  )
  await page.getByRole('link', { name: 'Выйти из теста' }).click()
  await expect(preview).toBeVisible()

  const subscribed = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/spaces/${source.id}/subscription`) &&
      response.request().method() === 'POST'
  )
  await preview.getByRole('button', { name: 'Добавить пространство' }).click()
  expect((await subscribed).status()).toBe(201)
  for (const path of ['/', '/spaces']) {
    await page.goto(path)
    await page
      .getByRole('button', {
        name: `Открыть пространство: ${source.title}`,
        exact: true,
      })
      .click()
    if (path === '/') {
      await expect(page).toHaveURL(
        new RegExp(`/spaces/${source.id}\\?view=public$`)
      )
      await expect(
        page.getByRole('heading', { name: source.title, exact: true })
      ).toBeVisible()
      await expect(page.getByText(/Важный тезис/)).toBeVisible()
      await expect(
        page.getByRole('button', { name: 'Удалить пространство', exact: true })
      ).toHaveCount(0)
      await expect(
        page.getByRole('button', { name: 'Сгенерировать выжимку', exact: true })
      ).toHaveCount(0)
    } else {
      await expect(preview).toBeVisible()
      await preview
        .getByRole('button', { name: 'Закрыть', exact: true })
        .click()
      await expect(preview).toHaveCount(0)
    }
  }
  await page.goto(`/spaces/${destination.id}`)
  await expect(page.getByText('Generated test', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByText('Generated test', { exact: true })).toBeVisible()

  const closed = await request.patch(`${backend}/spaces/${source.id}`, {
    headers,
    data: { is_public: false },
  })
  expect(closed.status()).toBe(200)
  // Closing a space does not revoke independently public materials.
  await page.goto(`/spaces/${destination.id}`)
  await expect(page.getByText('Generated test', { exact: true })).toBeVisible()
  const hidden = await request.patch(
    `${backend}/api/v1/materials/${material.id}/privacy`,
    { headers, data: { is_public: false } }
  )
  expect(hidden.status()).toBe(200)
  await page.goto(`/spaces/${destination.id}`)
  await expect(
    page.getByRole('heading', { level: 1, name: destination.title })
  ).toBeVisible()
  await expect(page.getByText('Generated test', { exact: true })).toHaveCount(0)
  const unavailable = await request.get(
    `${backend}/spaces/${source.id}/preview`,
    {
      headers: { Authorization: `Bearer ${auth.access_token}` },
    }
  )
  expect(unavailable.status()).toBe(404)
})

async function session(request: APIRequestContext) {
  const response = await request.get(`${backend}/__test__/session`)
  return response.json()
}

async function login(page: Page, request: APIRequestContext) {
  const data = await session(request)
  await page.route(`${backend}/auth/v1/**`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      json: route.request().url().includes('/token') ? data : data.user,
    })
  })
  await page.goto('/auth')
  await page.getByPlaceholder('Электронная почта').fill('owner@example.test')
  await page
    .getByPlaceholder('Пароль', { exact: true })
    .fill('TestPassword123!')
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(
    page.getByRole('heading', { name: 'Последние открытые пространства' })
  ).toBeVisible()
  return data
}

async function createSpace(
  request: APIRequestContext,
  token: string,
  title: string,
  isPublic = false
) {
  const subjects = await (await request.get(`${backend}/subjects`)).json()
  const subject =
    subjects.find((item: { name: string }) => item.name === 'Математика') ??
    subjects[0]
  const response = await request.post(`${backend}/spaces`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { subject_id: subject.id, title, is_public: isPublic },
  })
  expect(response.status()).toBe(201)
  return response.json()
}

async function openUpload(
  page: Page,
  spaceId: string,
  name: string,
  content: string
) {
  await page
    .getByRole('complementary')
    .getByRole('button', { name: 'Загрузить материал', exact: true })
    .click()
  const dialog = page.getByRole('dialog', { name: 'Загрузка материала' })
  await expect(
    dialog.locator('select option').filter({ hasText: 'Личные материалы' })
  ).toHaveCount(1)
  await dialog.locator('input[type=file]').setInputFiles({
    name,
    mimeType: 'text/plain',
    buffer: Buffer.from(content),
  })
  await dialog.getByLabel('Целевое пространство').selectOption(spaceId)
  return dialog
}

test('auth guard and real dashboard data', async ({ page, request }) => {
  await page.goto('/catalog')
  await expect(page).toHaveURL(/\/auth$/)
  const { access_token: token } = await login(page, request)
  const space = await createSpace(request, token, 'Пространство дашборда E2E')
  const material = await uploadForDetails(
    request,
    token,
    space.id,
    'Конспект дашборда E2E'
  )
  const loaded = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/api/v1/dashboard'
  )
  await page.reload()
  expect((await loaded).status()).toBe(200)
  const row = page.getByRole('row').filter({ hasText: material.title })
  await expect(row).toBeVisible()
  await expect(
    page.getByText('Публичный материал 11', { exact: true })
  ).toHaveCount(0)
  await expect(
    page.getByText('Секретный материал', { exact: true })
  ).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: /Профиль пользователя owner/ })
  ).toBeVisible()
  let privateLinkRequests = 0
  page.on('request', (request) => {
    if (request.url().endsWith(`/materials/${material.id}/download-link`))
      privateLinkRequests++
  })
  await row.getByRole('button', { name: material.title, exact: true }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Поделиться', exact: true })
    .click()
  await expect(
    page.getByText('Материал приватный', { exact: true })
  ).toBeVisible()
  await expect(page.getByText(/сначала опубликуйте материал/)).toBeVisible()
  expect(privateLinkRequests).toBe(0)
  const published = await request.patch(
    `${backend}/api/v1/materials/${material.id}/privacy`,
    {
      headers: { Authorization: `Bearer ${token}` },
      data: { is_public: true },
    }
  )
  expect(published.status()).toBe(200)
  await page.reload()
  await expect(row).toBeVisible()
  page.on('dialog', (dialog) => dialog.accept())
  const shared = page.waitForResponse((response) =>
    response.url().endsWith('/download-link')
  )
  await row.getByRole('button', { name: material.title, exact: true }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Поделиться', exact: true })
    .click()
  expect((await shared).status()).toBe(200)
})

test('dashboard refreshes real uploads, renames, catalog links and privacy changes', async ({
  page,
  request,
}) => {
  const auth = await login(page, request)
  const headers = { Authorization: `Bearer ${auth.access_token}` }
  const target = await createSpace(
    request,
    auth.access_token,
    'Главная полный сценарий E2E'
  )
  const author = await (
    await request.get(`${backend}/__test__/session?other_user=true`)
  ).json()
  const authorHeaders = { Authorization: `Bearer ${author.access_token}` }
  const source = await createSpace(
    request,
    author.access_token,
    'Источник главной E2E',
    true
  )
  const original = await uploadForDetails(
    request,
    author.access_token,
    source.id,
    'Публичный источник главной E2E'
  )
  await page.reload()
  await page
    .getByRole('button', { name: `Действия для ${target.title}`, exact: true })
    .click()
  await page.getByRole('button', { name: 'Переименовать', exact: true }).click()
  const rename = page.getByRole('dialog', {
    name: 'Переименовать пространство',
  })
  const title = 'Главная переименовано E2E'
  await rename.getByLabel('Название пространства').fill(title)
  await rename.getByRole('button', { name: 'Сохранить', exact: true }).click()
  const card = page.getByRole('article').filter({
    has: page.getByRole('button', {
      name: `Открыть пространство: ${title}`,
      exact: true,
    }),
  })
  await expect(card).toBeVisible()
  const saved = await request.get(`${backend}/spaces/${target.id}`, { headers })
  expect((await saved.json()).title).toBe(title)

  const uploadTitle = 'Главная загрузка E2E.txt'
  const content = `Dashboard upload ${target.id}`
  const upload = await openUpload(page, target.id, uploadTitle, content)
  const uploaded = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/spaces/${target.id}/materials`) &&
      response.request().method() === 'POST'
  )
  await upload
    .getByRole('button', { name: 'Загрузить материал', exact: true })
    .click()
  const uploadedResponse = await uploaded
  expect(uploadedResponse.status()).toBe(201)
  const ownMaterial = await uploadedResponse.json()
  const table = page.getByRole('table', { name: 'Последние учебные материалы' })
  await expect(
    table.getByRole('button', { name: uploadTitle, exact: true })
  ).toBeVisible()
  await expect(card.getByText('1 файл', { exact: true })).toBeVisible()
  await table.getByRole('button', { name: uploadTitle, exact: true }).click()
  const preview = page.getByRole('dialog', {
    name: `Предпросмотр материала: ${uploadTitle}`,
  })
  await expect(preview.getByText(content, { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await page
    .getByRole('button', { name: `Действия для ${title}`, exact: true })
    .click()
  await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  const deletion = page.getByRole('dialog', { name: 'Удалить пространство?' })
  await expect(
    deletion.getByRole('button', { name: 'Удалить пространство', exact: true })
  ).toBeDisabled()
  await deletion.getByRole('button', { name: 'Отмена', exact: true }).click()

  await page.goto('/catalog')
  await page.getByRole('searchbox').fill(original.title)
  const catalogRow = page
    .locator('[class*="row_"]')
    .filter({ hasText: original.title })
  await catalogRow
    .getByRole('button', {
      name: 'Добавить материал в пространство',
      exact: true,
    })
    .click()
  const linkForm = catalogRow.getByRole('form', {
    name: 'Добавить в пространство',
  })
  await linkForm.getByRole('radio', { name: title, exact: true }).check()
  const linked = page.waitForResponse(
    (response) =>
      response
        .url()
        .endsWith(`/spaces/${target.id}/materials/${original.id}`) &&
      response.request().method() === 'POST'
  )
  await linkForm
    .getByRole('button', { name: `Добавить в «${title}»`, exact: true })
    .click()
  expect((await linked).status()).toBe(201)
  await page.goto('/')
  await expect(
    table.getByRole('button', { name: original.title, exact: true })
  ).toHaveCount(1)
  await expect(card.getByText('2 файла', { exact: true })).toBeVisible()
  await page.reload()
  await expect(
    table.getByRole('button', { name: original.title, exact: true })
  ).toHaveCount(1)
  await expect(card.getByText('2 файла', { exact: true })).toBeVisible()

  const hidden = await request.patch(
    `${backend}/api/v1/materials/${original.id}/privacy`,
    {
      headers: authorHeaders,
      data: { is_public: false },
    }
  )
  expect(hidden.status()).toBe(200)
  await page.reload()
  await expect(
    table.getByRole('button', { name: original.title, exact: true })
  ).toHaveCount(0)
  await expect(card.getByText('1 файл', { exact: true })).toBeVisible()
  const deletedMaterial = await request.delete(
    `${backend}/materials/${ownMaterial.id}`,
    { headers }
  )
  expect(deletedMaterial.status()).toBe(204)
  await page.reload()
  await expect(card.getByText('0 файлов', { exact: true })).toBeVisible()
  await page
    .getByRole('button', { name: `Действия для ${title}`, exact: true })
    .click()
  await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  const removed = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/spaces/${target.id}`) &&
      response.request().method() === 'DELETE'
  )
  await deletion
    .getByRole('button', { name: 'Удалить пространство', exact: true })
    .click()
  expect((await removed).status()).toBe(204)
  await expect(card).toHaveCount(0)
  await page.reload()
  await expect(card).toHaveCount(0)
  const originalFile = await request.get(
    `${backend}/materials/${original.id}/file`,
    { headers: authorHeaders }
  )
  expect(originalFile.status()).toBe(200)
  expect(await originalFile.text()).toContain(`Source ${source.id}`)
})

test('profile sign out returns to auth and clears access to protected pages', async ({
  page,
  request,
}, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 })
  await login(page, request)
  let logoutRequests = 0
  let releaseLogout = () => {}
  const pendingLogout = new Promise<void>((resolve) => {
    releaseLogout = resolve
  })
  await page.route(`${backend}/auth/v1/logout?**`, async (route) => {
    if (route.request().method() === 'POST') {
      logoutRequests++
      await pendingLogout
    }
    await route.fulfill({
      status: 204,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers':
          'authorization, apikey, x-client-info, content-type',
        'access-control-allow-methods': 'POST, OPTIONS',
      },
    })
  })
  await page.getByRole('button', { name: /Профиль пользователя/ }).click()
  const menuAction = page.getByRole('button', {
    name: 'Выйти из аккаунта',
    exact: true,
  })
  const dialog = page.getByRole('dialog', {
    name: 'Выйти из аккаунта?',
    exact: true,
  })
  const cancel = dialog.getByRole('button', { name: 'Отмена', exact: true })
  const close = dialog.getByRole('button', {
    name: 'Закрыть подтверждение выхода',
  })
  const confirm = dialog.getByRole('button', { name: 'Выйти', exact: true })
  await menuAction.click()
  await expect(dialog).toBeVisible()
  await expect(cancel).toBeFocused()
  expect(logoutRequests).toBe(0)
  await expect(
    dialog.getByText('Вы уверены, что хотите завершить текущую сессию?', {
      exact: true,
    })
  ).toBeVisible()
  await expect(
    dialog.getByText(
      'Для повторного входа потребуется ввести email и пароль.',
      { exact: true }
    )
  ).toBeVisible()
  await page.screenshot({
    path: testInfo.outputPath('logout-confirmation-page.png'),
  })
  await dialog.screenshot({
    path: testInfo.outputPath('logout-confirmation.png'),
  })
  const bounds = await dialog.boundingBox()
  expect(bounds).not.toBeNull()
  for (const [key, value] of Object.entries({
    x: 719,
    y: 387,
    width: 482,
    height: 246,
  })) {
    expect(
      Math.abs(bounds![key as keyof typeof bounds] - value)
    ).toBeLessThanOrEqual(1)
  }
  await expect(dialog).toHaveCSS('background-color', 'rgb(22, 22, 28)')
  await expect(dialog).toHaveCSS('border-top-color', 'rgb(40, 40, 49)')
  await expect(dialog.getByRole('heading')).toHaveCSS('font-size', '20px')
  await expect(confirm).toHaveCSS('background-color', 'rgb(239, 68, 68)')
  await expect(cancel).toHaveCSS('background-color', 'rgb(30, 30, 36)')
  const welcome = dialog.getByRole('button', {
    name: 'Закрыть уведомление «Вы вошли в аккаунт»',
    exact: true,
  })
  if (await welcome.isVisible()) await welcome.click()
  await cancel.focus()
  await page.keyboard.press('Tab')
  await expect(confirm).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(close).toBeFocused()
  await cancel.click()
  await expect(dialog).toHaveCount(0)
  await expect(menuAction).toBeFocused()
  for (const action of ['close', 'escape', 'backdrop']) {
    await menuAction.click()
    await expect(dialog).toBeVisible()
    if (action === 'close') await close.click()
    else if (action === 'escape') await page.keyboard.press('Escape')
    else await page.mouse.click(10, 10)
    await expect(dialog).toHaveCount(0)
    await expect(menuAction).toBeVisible()
    expect(logoutRequests).toBe(0)
    expect(
      await page.evaluate(() =>
        Boolean(localStorage.getItem('studyhub-auth-session'))
      )
    ).toBe(true)
  }
  await page.setViewportSize({ width: 375, height: 812 })
  await menuAction.click()
  await expect(dialog).toBeVisible()
  const mobile = await dialog.boundingBox()
  expect(mobile!.x).toBeGreaterThanOrEqual(16)
  expect(mobile!.x + mobile!.width).toBeLessThanOrEqual(359)
  await expect(confirm).toBeVisible()
  await cancel.click()
  await page.setViewportSize({ width: 1920, height: 1080 })
  await menuAction.click()
  const logoutSent = page.waitForRequest(
    (request) =>
      request.method() === 'POST' && request.url().includes('/auth/v1/logout')
  )
  await confirm.click()
  try {
    await logoutSent
    await expect(
      dialog.getByRole('button', { name: 'Выходим…', exact: true })
    ).toBeDisabled()
    await expect(cancel).toBeDisabled()
    await expect(close).toBeDisabled()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeVisible()
    expect(logoutRequests).toBe(1)
  } finally {
    releaseLogout()
  }
  await expect(page).toHaveURL(/\/auth$/)
  expect(
    await page.evaluate(() =>
      Boolean(localStorage.getItem('studyhub-auth-session'))
    )
  ).toBe(false)
  await page.goto('/my-materials')
  await expect(page).toHaveURL(/\/auth$/)
})

test('space create rename subscription and delete', async ({
  page,
  request,
}) => {
  await login(page, request)
  await page.getByRole('button', { name: 'Пространства', exact: true }).click()
  await expect(
    page.getByText('Личные материалы', { exact: true })
  ).toBeVisible()
  await page
    .getByRole('button', { name: 'Создать новое пространство', exact: true })
    .click()
  await page.getByLabel('Название пространства').fill('Новое пространство E2E')
  await page
    .getByRole('button', { name: 'Создать пространство', exact: true })
    .click()
  await expect(
    page.getByText('Новое пространство E2E', { exact: true })
  ).toBeVisible()
  await page
    .getByRole('button', {
      name: 'Действия для Новое пространство E2E',
      exact: true,
    })
    .click()
  await page.getByRole('button', { name: 'Переименовать', exact: true }).click()
  const rename = page.getByRole('dialog', {
    name: 'Переименовать пространство',
  })
  await rename
    .getByLabel('Название пространства')
    .fill('Переименованное пространство')
  await rename.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(
    page.getByRole('button', {
      name: 'Открыть пространство: Переименованное пространство',
      exact: true,
    })
  ).toBeVisible()
  await page
    .getByRole('button', {
      name: 'Добавить публичное пространство',
      exact: true,
    })
    .click()
  await page
    .getByRole('button', {
      name: 'Предпросмотр пространства Публичные лекции',
      exact: true,
    })
    .click()
  const spacePreview = page.getByRole('dialog', {
    name: 'Предпросмотр: Публичные лекции',
  })
  await expect(
    spacePreview.getByRole('heading', { name: 'Прикреплённые файлы (12)' })
  ).toBeVisible()
  await expect(
    spacePreview.getByText('Общая выжимка ещё не создана')
  ).toBeVisible()
  await spacePreview
    .getByRole('button', { name: 'Добавить пространство' })
    .click()
  await expect(
    page.getByText('Публичные лекции', { exact: true })
  ).toBeVisible()
  await page
    .getByRole('button', { name: 'Действия для Публичные лекции', exact: true })
    .click()
  await page.getByRole('button', { name: 'Отписаться', exact: true }).click()
  await page
    .getByRole('dialog', { name: 'Отписаться?' })
    .getByRole('button', { name: 'Отписаться', exact: true })
    .click()
  await expect(page.getByText('Публичные лекции', { exact: true })).toHaveCount(
    0
  )
  await page
    .getByRole('button', {
      name: 'Действия для Переименованное пространство',
      exact: true,
    })
    .click()
  await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  await page
    .getByRole('dialog', { name: 'Удалить пространство?' })
    .getByRole('button', { name: 'Удалить пространство', exact: true })
    .click()
  await expect(
    page.getByRole('button', {
      name: 'Открыть пространство: Переименованное пространство',
      exact: true,
    })
  ).toHaveCount(0)
})

test('upload metadata and duplicate reuse in another space', async ({
  page,
  request,
}) => {
  const auth = await login(page, request)
  const first = await createSpace(request, auth.access_token, 'Загрузка E2E A')
  const second = await createSpace(request, auth.access_token, 'Загрузка E2E B')
  page.on('dialog', (dialog) => dialog.accept())
  const dialog = await openUpload(
    page,
    first.id,
    'unique.txt',
    'Unique e2e content'
  )
  await expect(dialog.getByLabel('Название материала')).toHaveCount(0)
  await expect(dialog.getByLabel('Автор(ы)')).toHaveCount(0)
  await expect(
    dialog.getByLabel('Предмет / Раздел').locator('option:checked')
  ).toHaveText('Математика')
  const uploaded = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/spaces/${first.id}/materials`) &&
      response.request().method() === 'POST'
  )
  await expect(
    dialog.getByRole('button', { name: 'Загрузить материал', exact: true })
  ).toBeEnabled()
  await dialog
    .getByRole('button', { name: 'Загрузить материал', exact: true })
    .click()
  const response = await uploaded
  expect(response.status()).toBe(201)
  expect(response.request().headers()['content-type']).toContain(
    'multipart/form-data; boundary='
  )
  const material = await response.json()
  expect(material.authors).toBe('Не указан')
  expect(material.title).toBe('unique.txt')
  expect(material.subject_id).toBe(first.subject_id)
  expect(material.file_size_bytes).toBe(Buffer.byteLength('Unique e2e content'))
  await expect(dialog).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'unique.txt', exact: true })
  ).toBeVisible()

  const repeated = await openUpload(
    page,
    second.id,
    'renamed.txt',
    'Unique e2e content'
  )
  await expect(
    repeated.getByText('Такой материал уже есть в каталоге:')
  ).toBeVisible()
  await expect(
    repeated.getByRole('button', {
      name: 'Загрузить материал',
      exact: true,
    })
  ).toBeEnabled()
  await repeated
    .getByRole('button', { name: 'Загрузить материал', exact: true })
    .click()
  await expect(repeated).toHaveCount(0)
  const headers = { Authorization: `Bearer ${auth.access_token}` }
  const all = await (
    await request.get(`${backend}/materials`, { headers })
  ).json()
  expect(
    all.filter((row: { title: string }) => row.title === 'unique.txt')
  ).toHaveLength(1)
  const linked = await (
    await request.get(`${backend}/materials?space_id=${second.id}`, { headers })
  ).json()
  expect(linked.map((row: { id: string }) => row.id)).toContain(material.id)
  await page
    .getByRole('button', {
      name: `Открыть пространство: ${second.title}`,
      exact: true,
    })
    .click()
  await expect(page).toHaveURL(new RegExp(`/spaces/${second.id}$`))
  await expect(
    page
      .getByRole('region', { name: 'Материалы пространства' })
      .getByRole('button', { name: 'unique.txt', exact: true })
  ).toBeVisible()
})

test('private duplicate hides metadata and blocks upload', async ({
  page,
  request,
}) => {
  await login(page, request)
  await page
    .getByRole('complementary')
    .getByRole('button', { name: 'Загрузить материал', exact: true })
    .click()
  const dialog = page.getByRole('dialog', { name: 'Загрузка материала' })
  await expect(
    dialog.locator('select option').filter({ hasText: 'Личные материалы' })
  ).toHaveCount(1)
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'private-copy.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('private-content'),
  })
  await expect(
    dialog.getByText('Такой материал уже есть в каталоге:')
  ).toBeVisible()
  await expect(dialog.getByText('Секретный материал')).toHaveCount(0)
  await expect(dialog.getByText('Скрытый автор')).toHaveCount(0)
  await expect(
    dialog.getByRole('button', { name: 'Загрузить материал', exact: true })
  ).toBeDisabled()
})

test('catalog scrolls, searches, previews, links and downloads materials', async ({
  page,
  request,
}, testInfo) => {
  const auth = await login(page, request)
  page.on('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Каталог', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Общий каталог' })
  ).toBeVisible()
  await expect(
    page.getByText('Публичный материал 11', { exact: true })
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Вперед', exact: true })
  ).toHaveCount(0)
  await page
    .getByRole('button', { name: 'Публичный материал 00', exact: true })
    .scrollIntoViewIfNeeded()
  await expect(
    page.getByText('Публичный материал 06', { exact: true })
  ).toBeVisible()
  await page
    .getByRole('button', {
      name: 'Название материала',
      exact: true,
    })
    .click()
  await expect(
    page.getByText('Публичный материал 00', { exact: true })
  ).toBeVisible()
  await page.getByRole('searchbox').fill('Описание лекции 11')
  await expect(
    page.getByText('Публичный материал 11', { exact: true })
  ).toBeVisible()
  await expect(
    page.getByText('Публичный материал 00', { exact: true })
  ).toHaveCount(0)
  const target = await createSpace(
    request,
    auth.access_token,
    'Из каталога E2E'
  )
  await page.reload()
  await page.getByRole('searchbox').fill('Публичный материал 00')
  await expect(
    page.getByText('Публичный материал 00', { exact: true })
  ).toBeVisible()
  const row = page
    .locator('[class*="row_"]')
    .filter({ hasText: 'Публичный материал 00' })
  await row
    .getByRole('button', {
      name: 'Добавить материал в пространство',
      exact: true,
    })
    .click()
  const linkForm = row.getByRole('form', { name: 'Добавить в пространство' })
  const unexpectedLinks: string[] = []
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.endsWith('/materials/link'))
      unexpectedLinks.push(request.url())
  })
  await linkForm.getByRole('radio', { name: target.title, exact: true }).check()
  await expect(
    linkForm.getByRole('radio', { name: target.title })
  ).toBeChecked()
  const linked = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.startsWith(
        `/spaces/${target.id}/materials/`
      ) && response.request().method() === 'POST'
  )
  await linkForm
    .getByRole('button', { name: `Добавить в «${target.title}»`, exact: true })
    .click()
  const linkedResponse = await linked
  expect(linkedResponse.status()).toBe(201)
  expect(linkedResponse.request().postData()).toBe(null)
  expect(unexpectedLinks).toEqual([])
  await expect(linkForm.getByText('Добавлено', { exact: true })).toBeVisible()
  await expect(
    page.getByText(
      `Материал успешно добавлен в пространство «${target.title}»`,
      { exact: true }
    )
  ).toBeVisible()
  const headers = { Authorization: `Bearer ${auth.access_token}` }
  await expect
    .poll(
      async () =>
        (
          await (
            await request.get(`${backend}/materials?space_id=${target.id}`, {
              headers,
            })
          ).json()
        ).length
    )
    .toBe(1)
  await page.reload()
  await page.getByRole('searchbox').fill('Публичный материал 00')
  await row
    .getByRole('button', { name: 'Добавить материал в пространство' })
    .click()
  await expect(linkForm.getByText('Добавлено', { exact: true })).toBeVisible()
  await expect(linkForm.getByRole('radio', { name: target.title })).toHaveCount(
    0
  )
  await page.keyboard.press('Escape')
  await expect(linkForm).toHaveCount(0)
  const download = page.waitForEvent('download')
  await page.getByText('Публичный материал 00', { exact: true }).click()
  const preview = page.getByRole('dialog', {
    name: 'Предпросмотр материала: Публичный материал 00',
  })
  await expect(
    preview.getByText('public-content-0', { exact: true })
  ).toBeVisible()
  await preview.getByRole('button', { name: 'Скачать' }).click()
  expect((await download).suggestedFilename()).toBe('Публичный материал 00.txt')
  await page.keyboard.press('Escape')
  await expect(preview).not.toBeVisible()
  await page.screenshot({
    path: testInfo.outputPath('catalog-integrated.png'),
    fullPage: true,
  })
})

test('temporary link works and expires', async ({ request }) => {
  const auth = await session(request)
  const headers = { Authorization: `Bearer ${auth.access_token}` }
  const page = await (
    await request.get(`${backend}/api/v1/materials?limit=1`, { headers })
  ).json()
  const response = await request.post(
    `${backend}/api/v1/materials/${page.items[0].id}/download-link?expires_in=2`,
    { headers }
  )
  expect(response.status()).toBe(200)
  const link = await response.json()
  expect((await request.get(link.url)).status()).toBe(200)
  await new Promise((resolve) => setTimeout(resolve, 2200))
  expect((await request.get(link.url)).status()).toBe(403)
})

test('shared link keeps its signature and replaces an internal Docker address', async ({
  page,
  request,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async () => {
          throw new Error('Clipboard unavailable')
        },
      },
    })
  })
  const auth = await login(page, request)
  const space = await createSpace(
    request,
    auth.access_token,
    'Внешняя ссылка E2E',
    true
  )
  const material = await uploadForDetails(
    request,
    auth.access_token,
    space.id,
    'Ссылка из Docker E2E'
  )
  let originalQuery = ''
  await page.route(
    `${backend}/api/v1/materials/${material.id}/download-link`,
    async (route) => {
      const response = await route.fetch()
      expect(response.status()).toBe(200)
      const link = await response.json()
      const url = new URL(link.url)
      originalQuery = url.search
      url.host = 'backend:8000'
      await route.fulfill({ response, json: { ...link, url: url.href } })
    }
  )
  await page.reload()
  const row = page.getByRole('row').filter({ hasText: material.title })
  await row.getByRole('button', { name: material.title, exact: true }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Поделиться', exact: true })
    .click()
  const notice = page
    .getByRole('status')
    .filter({ hasText: 'Скопируйте ссылку. Она действует 5 минут.' })
  const address = notice.getByText(/^http/)
  await expect(address).toBeVisible()
  const link = new URL((await address.textContent())!)
  expect(link.origin).toBe(backend)
  expect(link.pathname).toBe(`/api/v1/materials/${material.id}/file`)
  expect(link.search).toBe(originalQuery)
  const file = await request.get(link.href)
  expect(file.status()).toBe(200)
  expect(await file.text()).toContain(`Source ${space.id}`)
})

test('catalog displays API errors', async ({ page, request }) => {
  await login(page, request)
  let requests = 0
  await page.route('**/api/v1/materials?**', async (route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.continue()
      return
    }
    requests += 1
    await route.fulfill({
      status: 503,
      json: { detail: 'Тестовая недоступность каталога' },
      headers: { 'access-control-allow-origin': '*' },
    })
  })
  await page.getByRole('button', { name: 'Каталог', exact: true }).click()
  const notice = page
    .getByRole('alert')
    .filter({ hasText: 'Каталог недоступен' })
  await expect(
    notice.getByText('Тестовая недоступность каталога')
  ).toBeVisible()
  const beforeRetry = requests
  await page.getByRole('button', { name: 'Повторить', exact: true }).click()
  await expect.poll(() => requests).toBeGreaterThan(beforeRetry)
  await page
    .getByRole('button', { name: 'Закрыть уведомление «Каталог недоступен»' })
    .click()
  await expect(notice).not.toBeVisible()
})

test('upload validates server limits and accepts drag and drop', async ({
  page,
  request,
}) => {
  await login(page, request)
  await page
    .getByRole('complementary')
    .getByRole('button', { name: 'Загрузить материал', exact: true })
    .click()
  const dialog = page.getByRole('dialog', { name: 'Загрузка материала' })
  await expect(
    dialog.locator('select option').filter({ hasText: 'Личные материалы' })
  ).toHaveCount(1)
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'empty.txt',
    mimeType: 'text/plain',
    buffer: Buffer.alloc(0),
  })
  const warningTitle = 'Размер файла должен быть больше 0 и не превышать 1 МБ'
  const notice = page.getByRole('status').filter({ hasText: warningTitle })
  const dismiss = page.getByRole('button', {
    name: `Закрыть уведомление «${warningTitle}»`,
  })
  await expect(notice.getByText(warningTitle, { exact: true })).toBeVisible()
  await expect(notice.getByText('empty.txt', { exact: true })).toBeVisible()
  await dismiss.click()
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'large.txt',
    mimeType: 'text/plain',
    buffer: Buffer.alloc(1024 * 1024 + 1),
  })
  await expect(notice.getByText(warningTitle, { exact: true })).toBeVisible()
  await expect(notice.getByText('large.txt', { exact: true })).toBeVisible()
  await dismiss.click()
  const transfer = await page.evaluateHandle(() => {
    const data = new DataTransfer()
    data.items.add(
      new File(['Drag and drop contents'], 'dropped.txt', {
        type: 'text/plain',
      })
    )
    return data
  })
  const dropzone = dialog
    .getByText('Перетащите файл сюда или выберите на компьютере')
    .locator('..')
  await dropzone.dispatchEvent('drop', { dataTransfer: transfer })
  await expect(dialog.getByText('dropped.txt', { exact: true })).toBeVisible()
  await dialog
    .getByLabel('Целевое пространство', { exact: true })
    .selectOption({ label: 'Личные материалы' })
  await expect(
    dialog.getByLabel('Предмет / Раздел').locator('option:checked')
  ).toHaveText('Математика')
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click()
})

test('blocked deletion keeps the space card and shows API explanation', async ({
  page,
  request,
}) => {
  const auth = await login(page, request)
  const space = await createSpace(
    request,
    auth.access_token,
    'Удаление заблокировано E2E'
  )
  await page.route(`**/spaces/${space.id}`, async (route) => {
    if (route.request().method() !== 'DELETE') {
      await route.continue()
      return
    }
    await route.fulfill({
      status: 409,
      headers: { 'access-control-allow-origin': '*' },
      json: {
        detail:
          'Удаление пространства заблокировано связанными материалами или тестами',
      },
    })
  })
  await page.getByRole('button', { name: 'Пространства', exact: true }).click()
  await page
    .getByRole('button', { name: `Действия для ${space.title}`, exact: true })
    .click()
  await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  await page
    .getByRole('dialog', { name: 'Удалить пространство?' })
    .getByRole('button', { name: 'Удалить пространство', exact: true })
    .click()
  await expect(
    page.getByText(
      'Удаление пространства заблокировано связанными материалами или тестами',
      { exact: true }
    )
  ).toBeVisible()
  await expect(page.getByText(space.title, { exact: true })).toBeVisible()
})

async function uploadForDetails(
  request: APIRequestContext,
  token: string,
  spaceId: string,
  title: string,
  pdfPath?: string
) {
  const response = await request.post(
    `${backend}/spaces/${spaceId}/materials`,
    {
      headers: { Authorization: `Bearer ${token}` },
      multipart: {
        title,
        file: pdfPath
          ? {
              name: 'source.pdf',
              mimeType: 'application/pdf',
              buffer: await readFile(pdfPath),
            }
          : {
              name: `${title}.txt`,
              mimeType: 'text/plain',
              buffer: Buffer.from(
                `Transactions are atomic. Source ${spaceId} ${title}.`
              ),
            },
      },
    }
  )
  expect(response.status()).toBe(201)
  return response.json()
}

test('editing moves an original while saved copies and file contents survive', async ({
  page,
  request,
}) => {
  const auth = await login(page, request)
  const headers = { Authorization: `Bearer ${auth.access_token}` }
  const authorSpace = await createSpace(
    request,
    auth.access_token,
    'Перенос — источник',
    true
  )
  const destination = await createSpace(
    request,
    auth.access_token,
    'Перенос — назначение'
  )
  const original = await uploadForDetails(
    request,
    auth.access_token,
    authorSpace.id,
    'Оригинал для переноса'
  )
  const other = await (
    await request.get(`${backend}/__test__/session?other_user=true`)
  ).json()
  const savedSpace = await createSpace(
    request,
    other.access_token,
    'Сохранённый чужой материал'
  )
  const saved = await request.post(
    `${backend}/spaces/${savedSpace.id}/materials/${original.id}`,
    {
      headers: { Authorization: `Bearer ${other.access_token}` },
    }
  )
  expect(saved.status()).toBe(201)

  await page.goto('/my-materials')
  await page
    .getByRole('button', {
      name: `Редактировать ${original.title}`,
      exact: true,
    })
    .click()
  const dialog = page.getByRole('dialog', { name: 'Редактирование материала' })
  await dialog.getByLabel('Целевое пространство').selectOption(destination.id)
  await dialog.getByLabel('Название материала').fill('Материал после переноса')
  const result = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/api/v1/materials/${original.id}`) &&
      response.request().method() === 'PATCH'
  )
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click()
  const response = await result
  expect(response.status()).toBe(200)
  expect(await response.json()).toMatchObject({
    id: original.id,
    space_id: destination.id,
    user_id: original.user_id,
    file_url: original.file_url,
  })
  await expect(dialog).toHaveCount(0)
  await page.reload()
  const row = page
    .getByRole('row')
    .filter({ hasText: 'Материал после переноса' })
  await expect(row).toContainText(destination.title)
  const previous = await request.get(
    `${backend}/materials?space_id=${authorSpace.id}`,
    { headers }
  )
  expect(
    (await previous.json()).some(
      (item: { id: string }) => item.id === original.id
    )
  ).toBe(false)
  const retained = await request.get(
    `${backend}/materials?space_id=${savedSpace.id}`,
    { headers: { Authorization: `Bearer ${other.access_token}` } }
  )
  expect(
    (await retained.json()).find(
      (item: { id: string }) => item.id === original.id
    )
  ).toMatchObject({ space_id: destination.id })
  const bytes = await request.get(`${backend}/materials/${original.id}/file`, {
    headers: { Authorization: `Bearer ${other.access_token}` },
  })
  expect(bytes.status()).toBe(200)
  expect(await bytes.text()).toContain(`Source ${authorSpace.id}`)

  await row
    .getByRole('button', {
      name: 'Редактировать Материал после переноса',
      exact: true,
    })
    .click()
  await dialog
    .getByRole('switch', { name: 'Публичность материала', exact: true })
    .click()
  const privacy = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/api/v1/materials/${original.id}`) &&
      response.request().method() === 'PATCH'
  )
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click()
  expect((await privacy).status()).toBe(200)
  await expect(dialog).toHaveCount(0)
  await page.reload()
  await expect(row.getByRole('switch')).toHaveAttribute('aria-checked', 'false')
  const denied = await request.get(`${backend}/materials/${original.id}/file`, {
    headers: { Authorization: `Bearer ${other.access_token}` },
  })
  expect(denied.status()).toBe(404)
})

test('space details persist summary and tests with real API contracts', async ({
  page,
  request,
}) => {
  const auth = await login(page, request)
  const space = await createSpace(
    request,
    auth.access_token,
    'Детали E2E генерация'
  )
  const material = await uploadForDetails(
    request,
    auth.access_token,
    space.id,
    'Лекция для генерации',
    process.env.E2E_PDF_FIXTURE ?? ''
  )
  const pageErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.goto(`/spaces/${space.id}`)
  await expect(
    page.getByRole('heading', { name: space.title, exact: true })
  ).toBeVisible()
  await page.getByRole('button', { name: material.title, exact: true }).click()
  const materialPreview = page.getByRole('dialog', {
    name: `Предпросмотр материала: ${material.title}`,
  })
  const firstPage = materialPreview.getByRole('img', {
    name: 'Страница 1',
    exact: true,
  })
  await expect(firstPage).toBeVisible()
  await expect(firstPage).toHaveAttribute('width', /^[1-9]\d*$/)
  await expect(firstPage).toHaveAttribute('height', /^[1-9]\d*$/)
  await materialPreview
    .getByRole('button', { name: 'Закрыть предпросмотр материала' })
    .click()
  const generatedSummary = page.waitForResponse((response) =>
    response.url().endsWith(`/spaces/${space.id}/summary/jobs`)
  )
  await page
    .getByRole('button', { name: 'Сгенерировать выжимку', exact: true })
    .click()
  expect((await generatedSummary).status()).toBe(202)
  await expect(page.locator('[class*="summaryText"]')).toContainText(
    'Важный тезис.'
  )
  await page.reload()
  await expect(page.locator('[class*="summaryText"]')).toContainText(
    'Важный тезис.'
  )
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Скачать', exact: true }).click()
  expect((await download).suggestedFilename()).toMatch(/\.pdf$/)

  await page
    .getByRole('button', { name: '+ Сгенерировать тест', exact: true })
    .click()
  const dialog = page.getByRole('dialog', { name: 'Генерация теста' })
  await expect(
    dialog
      .getByRole('group', { name: 'Количество вопросов' })
      .getByRole('button')
  ).toHaveCount(6)
  await expect(
    dialog.getByRole('button', { name: '30', exact: true })
  ).toBeDisabled()
  await dialog.getByRole('button', { name: '5', exact: true }).click()
  const generatedTest = page.waitForResponse((response) =>
    response.url().endsWith(`/spaces/${space.id}/tests/generate`)
  )
  await dialog
    .getByRole('button', { name: 'Сгенерировать тест', exact: true })
    .click()
  const response = await generatedTest
  expect(response.status()).toBe(200)
  expect(response.request().postDataJSON()).toEqual({
    material_ids: [material.id],
    count: 5,
    types: ['single', 'multiple', 'matching'],
    difficulty: 'medium',
  })
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('Generated test', { exact: true })).toBeVisible()
  await expect(page.getByText('(5 вопросов)', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByText('Generated test', { exact: true })).toBeVisible()
  await expect(page.locator('[class*="summaryText"]')).toContainText(
    'Важный тезис.'
  )
  await page.getByRole('button', { name: 'Пройти тест', exact: true }).click()
  await expect(page).toHaveURL(/\/tests\//)
  await page.getByRole('radio', { name: 'a', exact: true }).check()
  const nextQuestion = page.getByRole('button', { name: 'Следующий вопрос' })
  const nextPosition = await nextQuestion.boundingBox()
  await page.getByRole('button', { name: 'Следующий вопрос' }).click()
  expect(await nextQuestion.boundingBox()).toEqual(nextPosition)
  await page.getByRole('checkbox', { name: 'c', exact: true }).check()
  await page.getByRole('button', { name: 'Следующий вопрос' }).click()
  expect(await nextQuestion.boundingBox()).toEqual(nextPosition)
  const matching = page.getByRole('button', { name: /^Term one:/ })
  const nextMatching = page.getByRole('button', {
    name: 'Term two: Выбрать вариант',
  })
  await expect(nextMatching).toBeVisible()
  const before = await nextMatching.boundingBox()
  await matching.focus()
  await page.keyboard.press('Enter')
  await expect(matching).toHaveAttribute('aria-expanded', 'true')
  expect(await nextMatching.boundingBox()).toEqual(before)
  await page.keyboard.press('Tab')
  await expect(
    page.getByRole('button', { name: 'Definition two' })
  ).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(matching).toHaveAttribute('aria-expanded', 'false')
  await expect(matching).toHaveAccessibleName('Term one: Definition two')
  await page
    .getByRole('button', { name: 'Завершить тест', exact: true })
    .click()
  const confirmation = page.getByRole('dialog', { name: 'Завершить тест?' })
  await expect(confirmation).toBeVisible()
  await confirmation.getByRole('button', { name: 'Продолжить тест' }).click()
  await expect(confirmation).not.toBeVisible()
  await page
    .getByRole('button', { name: 'Завершить тест', exact: true })
    .click()
  await confirmation.getByRole('button', { name: 'Отправить ответы' }).click()
  await expect(
    page.getByRole('heading', { name: 'Результаты тестирования' })
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Вопрос 1: верно' })
  ).toBeVisible()
  const attemptId = new URL(page.url()).pathname.split('/').at(-1)
  const attemptUrl = `${backend}/api/v1/test-attempts/${attemptId}`
  const attemptHeaders = { Authorization: `Bearer ${auth.access_token}` }
  const savedAttempt = await (
    await request.get(attemptUrl, { headers: attemptHeaders })
  ).json()
  let displayPoints = 43 / 6
  // Only the browser response is changed here; the saved result stays precise.
  await page.route(attemptUrl, (route) =>
    route.fulfill({
      json: {
        ...savedAttempt,
        result: {
          ...savedAttempt.result,
          points: displayPoints,
          max_points: 10,
        },
      },
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'authorization',
      },
    })
  )
  for (const [points, label] of [
    [43 / 6, '7,17 из 10 баллов'],
    [7.5, '7,5 из 10 баллов'],
    [10, '10 из 10 баллов'],
    [0, '0 из 10 баллов'],
  ] as const) {
    displayPoints = points
    await page.reload()
    await expect(page.getByText(label, { exact: true })).toBeVisible()
  }
  await page.unroute(attemptUrl)
  await page.reload()
  expect(
    (await (await request.get(attemptUrl, { headers: attemptHeaders })).json())
      .result
  ).toEqual(savedAttempt.result)
  const submittedPair = page.getByRole('row').filter({
    has: page.getByRole('rowheader', { name: 'Term one', exact: true }),
  })
  await page.getByRole('button', { name: 'Вопрос 3: есть ошибка' }).click()
  await expect(
    submittedPair.getByRole('cell', { name: 'Definition two', exact: true })
  ).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: 'Вопрос 3: есть ошибка' }).click()
  await expect(
    submittedPair.getByRole('cell', { name: 'Definition two', exact: true })
  ).toBeVisible()
  const firstReview = page
    .getByRole('heading', { name: 'Вопрос 2: Question 1' })
    .locator('xpath=../..')
  await expect(firstReview.getByText('Private source quote')).toBeVisible()
  const popupOpened = page.waitForEvent('popup')
  await firstReview
    .getByRole('button', { name: 'Перейти к материалу (стр. 2)', exact: true })
    .click()
  const pdfViewer = await popupOpened
  await expect(pdfViewer).toHaveURL(/^blob:.*#page=2$/)
  await pdfViewer.close()
  await page
    .getByRole('link', { name: 'Ответить на вопросы с ошибками' })
    .click()
  await expect(
    page.getByRole('navigation', { name: 'Вопросы теста' }).getByRole('button')
  ).toHaveCount(4)
  await expect(
    page.getByRole('heading', { name: 'Question 1', exact: true })
  ).toBeVisible()
  await page.getByRole('checkbox', { name: 'a', exact: true }).check()
  await page.getByRole('button', { name: 'Следующий вопрос' }).click()
  await page.getByRole('button', { name: 'Назад' }).click()
  await expect(
    page.getByRole('checkbox', { name: 'a', exact: true })
  ).toBeChecked()
  for (const viewport of [
    { width: 1024, height: 768 },
    { width: 768, height: 1024 },
  ]) {
    await page.setViewportSize(viewport)
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(viewport.width)
    await expect(
      page.getByRole('progressbar', { name: 'Отвечено вопросов' })
    ).toBeVisible()
  }
  expect(pageErrors).toEqual([])
})

test('React renders stored markup as text', async ({ page, request }) => {
  const auth = await login(page, request)
  const literal = '<script type="text/plain">studyhub-text-marker</script>'
  const space = await createSpace(request, auth.access_token, literal)
  await uploadForDetails(request, auth.access_token, space.id, literal)
  await page.goto(`/spaces/${space.id}`)
  await expect(
    page.getByRole('heading', { name: literal, exact: true, level: 1 })
  ).toBeVisible()
  await expect(
    page.locator('article').getByRole('heading', { name: literal, exact: true })
  ).toBeVisible()
  await page.route(`${backend}/api/v1/tests/rendering-check`, (route) =>
    route.fulfill({
      json: {
        id: 'rendering-check',
        space_id: space.id,
        title: literal,
        questions: [
          {
            id: 'q1',
            type: 'single',
            prompt: literal,
            options: [{ id: 'a', text: literal }],
          },
        ],
      },
      headers: { 'access-control-allow-origin': '*' },
    })
  )
  await page.goto('/tests/rendering-check')
  await expect(
    page.getByRole('heading', { name: literal, exact: true, level: 2 })
  ).toBeVisible()
  await expect(
    page.getByRole('radio', { name: literal, exact: true })
  ).toBeVisible()
  await expect(
    page.locator('script').filter({ hasText: 'studyhub-text-marker' })
  ).toHaveCount(0)
})

test('space details detach borrowed materials and preserve saved originals after author deletion', async ({
  page,
  request,
}) => {
  const auth = await login(page, request)
  const space = await createSpace(
    request,
    auth.access_token,
    'Детали E2E отвязка',
    true
  )
  const own = await uploadForDetails(
    request,
    auth.access_token,
    space.id,
    'Исходная лекция'
  )
  const headers = { Authorization: `Bearer ${auth.access_token}` }
  const other = await (
    await request.get(`${backend}/__test__/session?other_user=true`)
  ).json()
  const otherHeaders = { Authorization: `Bearer ${other.access_token}` }
  const otherSpace = await createSpace(
    request,
    other.access_token,
    'Каскад удаления из пространства E2E'
  )
  expect(
    (
      await request.post(
        `${backend}/spaces/${otherSpace.id}/materials/${own.id}`,
        { headers: otherHeaders }
      )
    ).status()
  ).toBe(201)
  const publicSpaces = await (
    await request.get(`${backend}/spaces/public`, { headers })
  ).json()
  const source = publicSpaces.find(
    (s: { title: string }) => s.title === 'Публичные лекции'
  )
  const originals = await (
    await request.get(`${backend}/materials?space_id=${source.id}`, { headers })
  ).json()
  const borrowed = originals[0]
  const linked = await request.post(
    `${backend}/spaces/${space.id}/materials/${borrowed.id}`,
    { headers }
  )
  expect(linked.status()).toBe(201)
  await page.goto(`/spaces/${space.id}`)
  const active = page.locator('article[class*="activeCard"]')
  await expect(
    active.getByRole('heading', { name: own.title, exact: true })
  ).toBeVisible()
  let deletions = 0
  page.on('request', (request) => {
    if (request.method() === 'DELETE') deletions += 1
  })
  await active
    .getByRole('button', { name: `Меню материала ${own.title}` })
    .click()
  await expect(
    active.getByRole('button', { name: 'Убрать из пространства', exact: true })
  ).toHaveCount(0)
  await active
    .getByRole('button', { name: 'Удалить материал', exact: true })
    .click()
  const deletion = page.getByRole('alertdialog', { name: 'Удалить материал?' })
  await expect(
    deletion.getByText('Материал исчезнет у вас и из Общего каталога.', {
      exact: true,
    })
  ).toBeVisible()
  await expect(
    deletion.getByText(
      'В пространствах, куда материал уже добавлен, он останется доступен.'
    )
  ).toBeVisible()
  await deletion.getByRole('button', { name: 'Отмена', exact: true }).click()
  await expect(
    active.getByRole('heading', { name: own.title, exact: true })
  ).toBeVisible()
  expect(deletions).toBe(0)
  expect(
    (
      await request.get(`${backend}/materials/${own.id}/file`, { headers })
    ).status()
  ).toBe(200)
  await page
    .getByRole('button', { name: 'Следующий материал', exact: true })
    .click()
  await expect(
    active.getByRole('heading', { name: borrowed.title, exact: true })
  ).toBeVisible()
  await active
    .getByRole('button', { name: `Меню материала ${borrowed.title}` })
    .click()
  const detached = page.waitForResponse(
    (response) =>
      response.request().method() === 'DELETE' &&
      response
        .url()
        .endsWith(`/api/v1/spaces/${space.id}/materials/${borrowed.id}`)
  )
  await expect(
    active.getByRole('button', { name: 'Удалить материал', exact: true })
  ).toHaveCount(0)
  await active
    .getByRole('button', { name: 'Убрать из пространства', exact: true })
    .click()
  await page
    .getByRole('dialog', { name: 'Убрать материал из пространства?' })
    .getByRole('button', { name: 'Убрать из пространства', exact: true })
    .click()
  expect((await detached).status()).toBe(204)
  await page.reload()
  await expect(
    page.getByRole('heading', { name: own.title, exact: true })
  ).toBeVisible()
  await expect(
    page.getByRole('heading', { name: borrowed.title, exact: true })
  ).toHaveCount(0)
  const originalStillExists = await request.get(
    `${backend}/materials/${borrowed.id}/file`,
    { headers }
  )
  expect(originalStillExists.status()).toBe(200)
  await active
    .getByRole('button', { name: `Меню материала ${own.title}` })
    .click()
  await active
    .getByRole('button', { name: 'Удалить материал', exact: true })
    .click()
  const deleted = page.waitForResponse(
    (response) =>
      response.request().method() === 'DELETE' &&
      response.url().endsWith(`/materials/${own.id}`)
  )
  await deletion
    .getByRole('button', { name: 'Удалить материал', exact: true })
    .click()
  const deletedResponse = await deleted
  expect(deletedResponse.status()).toBe(204)
  expect(new URL(deletedResponse.url()).pathname).toBe(`/materials/${own.id}`)
  await expect(deletion).toHaveCount(0)
  await expect(
    page.getByText(/В пространстве пока нет материалов/)
  ).toBeVisible()
  await page.reload()
  await expect(
    page.getByText(/В пространстве пока нет материалов/)
  ).toBeVisible()
  expect(
    (
      await request.get(`${backend}/materials/${own.id}/file`, { headers })
    ).status()
  ).toBe(404)
  const retained = await (
    await request.get(`${backend}/materials?space_id=${otherSpace.id}`, {
      headers: otherHeaders,
    })
  ).json()
  expect(retained.map((item: { id: string }) => item.id)).toEqual([own.id])
  expect(retained[0].space_id).toBeNull()
  expect(retained[0].user_id).toBe(own.user_id)
  expect(
    (
      await request.get(`${backend}/materials/${own.id}/file`, {
        headers: otherHeaders,
      })
    ).status()
  ).toBe(200)
  expect(
    (await request.get(`${backend}/api/v1/materials`, { headers })).status()
  ).toBe(200)
  expect(
    (
      await request.get(`${backend}/materials/${borrowed.id}/file`, { headers })
    ).status()
  ).toBe(200)
  await page.goto('/my-materials')
  await expect(
    page.getByRole('button', { name: `Удалить ${own.title}`, exact: true })
  ).toHaveCount(0)
})

for (const operation of ['material', 'space'] as const) {
  test(`saved material stays usable after author deletes ${operation}`, async ({
    page,
    request,
  }) => {
    const reader = await login(page, request)
    const author = await (
      await request.get(`${backend}/__test__/session?other_user=true`)
    ).json()
    const source = await createSpace(
      request,
      author.access_token,
      `Удаляемый источник ${operation}`,
      true
    )
    const target = await createSpace(
      request,
      reader.access_token,
      `Сохранённые материалы ${operation}`
    )
    const material = await uploadForDetails(
      request,
      author.access_token,
      source.id,
      `Сохранённая лекция ${operation}`
    )
    const readerHeaders = { Authorization: `Bearer ${reader.access_token}` }
    const authorHeaders = { Authorization: `Bearer ${author.access_token}` }
    expect(
      (
        await request.post(
          `${backend}/spaces/${target.id}/materials/${material.id}`,
          {
            headers: readerHeaders,
          }
        )
      ).status()
    ).toBe(201)
    const path =
      operation === 'material'
        ? `/materials/${material.id}`
        : `/spaces/${source.id}`
    expect(
      (
        await request.delete(`${backend}${path}`, { headers: authorHeaders })
      ).status()
    ).toBe(204)
    await page.goto(`/spaces/${target.id}`)
    const active = page.locator('article[class*="activeCard"]')
    await expect(
      active.getByRole('heading', { name: material.title, exact: true })
    ).toBeVisible()
    await page.reload()
    await active
      .getByRole('button', { name: material.title, exact: true })
      .click()
    const preview = page.getByRole('dialog', {
      name: `Предпросмотр материала: ${material.title}`,
      exact: true,
    })
    await expect(preview.getByLabel('Текст материала')).toContainText(
      'Transactions are atomic.'
    )
    await preview
      .getByRole('button', { name: 'Закрыть предпросмотр материала' })
      .click()
    expect(
      (
        await request.get(`${backend}/materials/${material.id}/file`, {
          headers: readerHeaders,
        })
      ).status()
    ).toBe(200)
    expect(
      (
        await request.get(`${backend}/materials/${material.id}/file`, {
          headers: authorHeaders,
        })
      ).status()
    ).toBe(404)
    const catalog = await (
      await request.get(`${backend}/api/v1/materials`, {
        headers: readerHeaders,
      })
    ).json()
    expect(
      catalog.items.some((item: { id: string }) => item.id === material.id)
    ).toBe(false)
    await page.goto('/')
    await expect(
      page.getByRole('cell', { name: material.title, exact: true })
    ).toBeVisible()
    await page.reload()
    await expect(
      page.getByRole('cell', { name: material.title, exact: true })
    ).toBeVisible()
  })
}

test('space material deletion errors keep the original and allow retry', async ({
  page,
  request,
}) => {
  const auth = await login(page, request)
  const headers = { Authorization: `Bearer ${auth.access_token}` }
  const space = await createSpace(
    request,
    auth.access_token,
    'Ошибка удаления из пространства E2E'
  )
  const material = await uploadForDetails(
    request,
    auth.access_token,
    space.id,
    'Оригинал после ошибки E2E'
  )
  let reject = true
  await page.route(`${backend}/materials/${material.id}`, async (route) => {
    if (route.request().method() !== 'DELETE' || !reject)
      return route.continue()
    await route.fulfill({
      status: 503,
      headers: { 'access-control-allow-origin': '*' },
      json: { detail: 'Не удалось удалить материал' },
    })
  })
  await page.goto(`/spaces/${space.id}`)
  const active = page.locator('article[class*="activeCard"]')
  await active
    .getByRole('button', { name: `Меню материала ${material.title}` })
    .click()
  await active
    .getByRole('button', { name: 'Удалить материал', exact: true })
    .click()
  const deletion = page.getByRole('alertdialog', { name: 'Удалить материал?' })
  await deletion
    .getByRole('button', { name: 'Удалить материал', exact: true })
    .click()
  await expect(deletion.locator('form').getByRole('alert')).toHaveText(
    'Не удалось удалить материал'
  )
  await expect(active.locator('h3')).toHaveText(material.title)
  expect(
    (
      await request.get(`${backend}/materials/${material.id}/file`, { headers })
    ).status()
  ).toBe(200)
  reject = false
  const removed = page.waitForResponse(
    (response) =>
      response.request().method() === 'DELETE' &&
      response.url().endsWith(`/materials/${material.id}`)
  )
  await deletion
    .getByRole('button', { name: 'Удалить материал', exact: true })
    .click()
  expect((await removed).status()).toBe(204)
  await expect(deletion).toHaveCount(0)
  await expect(
    page.getByText(/В пространстве пока нет материалов/)
  ).toBeVisible()
  await page.reload()
  await expect(
    page.getByText(/В пространстве пока нет материалов/)
  ).toBeVisible()
})

test('space details report material request failure without substituting mocks', async ({
  page,
  request,
}) => {
  const auth = await login(page, request)
  const space = await createSpace(
    request,
    auth.access_token,
    'Детали E2E ошибка'
  )
  await page.route(`${backend}/materials?space_id=${space.id}`, (route) =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      json: { detail: 'Ошибка получения материалов E2E' },
    })
  )
  await page.goto(`/spaces/${space.id}`)
  await expect(
    page.getByText('Ошибка получения материалов E2E', { exact: true })
  ).toBeVisible()
})

for (const spacePublic of [false, true]) {
  test(`material privacy is independent of space, persists and preserves counts (${spacePublic})`, async ({
    page,
    request,
  }) => {
    const auth = await login(page, request)
    const headers = { Authorization: `Bearer ${auth.access_token}` }
    const space = await createSpace(
      request,
      auth.access_token,
      `Приватность E2E ${spacePublic}`,
      spacePublic
    )
    const material = await uploadForDetails(
      request,
      auth.access_token,
      space.id,
      `Видимость E2E ${spacePublic}`
    )
    await uploadForDetails(
      request,
      auth.access_token,
      space.id,
      `Сосед E2E ${spacePublic}`
    )
    const listing = page.waitForResponse((response) =>
      response.url().includes('/api/v1/users/me/materials?')
    )
    await page.goto('/my-materials')
    expect((await listing).status()).toBe(200)
    const row = page.getByRole('row').filter({
      has: page.getByText(material.title, { exact: true }),
    })
    const toggle = row.getByRole('switch')
    await expect(toggle).toHaveAttribute('aria-checked', String(spacePublic))
    const changed = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/materials/${material.id}/privacy`) &&
        response.request().method() === 'PATCH'
    )
    await toggle.click()
    expect((await changed).status()).toBe(200)
    await expect(toggle).toHaveAttribute('aria-checked', String(!spacePublic))
    await expect(toggle).toBeEnabled()
    await page.reload()
    await expect(toggle).toHaveAttribute('aria-checked', String(!spacePublic))
    const details = await (
      await request.get(`${backend}/spaces/${space.id}`, { headers })
    ).json()
    expect(details.is_public).toBe(spacePublic)
    expect(
      details.materials.items.find(
        (item: { id: string }) => item.id !== material.id
      ).is_public
    ).toBe(spacePublic)
    await page
      .getByRole('button', {
        name: spacePublic ? /^Приватные \(/ : /^Публичные \(/,
      })
      .click()
    await expect(row).toBeVisible()
    await page.goto('/catalog')
    await page.getByRole('searchbox').fill(material.title)
    await expect(page.getByText(material.title, { exact: true })).toHaveCount(
      spacePublic ? 0 : 1
    )
    // Both originals count even when one is private, including after reload.
    await page.goto('/spaces')
    const card = page.locator('article').filter({
      has: page.getByRole('button', {
        name: `Открыть пространство: ${space.title}`,
        exact: true,
      }),
    })
    await expect(card.getByText('2 файла', { exact: true })).toBeVisible()
    await page.reload()
    await expect(card.getByText('2 файла', { exact: true })).toBeVisible()
  })
}

for (const status of [403, 503]) {
  test(`privacy error ${status} leaves UI and database unchanged and allows retry`, async ({
    page,
    request,
  }) => {
    const auth = await login(page, request)
    const space = await createSpace(
      request,
      auth.access_token,
      `Ошибка видимости E2E ${status}`
    )
    const material = await uploadForDetails(
      request,
      auth.access_token,
      space.id,
      `Ошибка приватности E2E ${status}`
    )
    const path = `${backend}/api/v1/materials/${material.id}/privacy`
    await page.route(path, (route) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        json: { detail: `Проверка ошибки приватности ${status}` },
        headers: { 'access-control-allow-origin': '*' },
      })
    )
    await page.goto('/my-materials')
    const toggle = page
      .getByRole('row')
      .filter({
        has: page.getByText(material.title, { exact: true }),
      })
      .getByRole('switch')
    await expect(toggle).toHaveAttribute('aria-checked', 'false')
    await toggle.click()
    await expect(
      status >= 500
        ? page
            .locator('[data-tone="error"]')
            .getByText('В интерфейсе сохранён прежний статус материала.', {
              exact: true,
            })
        : page.getByText(`Проверка ошибки приватности ${status}`, {
            exact: true,
          })
    ).toBeVisible()
    await expect(toggle).toHaveAttribute('aria-checked', 'false')
    await expect(toggle).toBeEnabled()
    const own = await (
      await request.get(`${backend}/api/v1/users/me/materials`, {
        headers: { Authorization: `Bearer ${auth.access_token}` },
        params: { search: material.title },
      })
    ).json()
    expect(own.items[0].is_public).toBe(false)
    await page.unroute(path)
    if (status >= 500)
      await page
        .locator('[data-tone="error"]')
        .getByRole('button', { name: 'Повторить', exact: true })
        .click()
    else await toggle.click()
    await expect(toggle).toHaveAttribute('aria-checked', 'true')
  })
}

test('my materials follows server cursors before applying existing local filters', async ({
  page,
  request,
}) => {
  const auth = await login(page, request)
  const space = await createSpace(request, auth.access_token, 'Курсор E2E')
  for (const index of [1, 2, 3]) {
    await uploadForDetails(
      request,
      auth.access_token,
      space.id,
      `Курсорный файл E2E ${index}`
    )
  }
  const cursors: string[] = []
  await page.route(`${backend}/api/v1/users/me/materials?**`, async (route) => {
    const url = new URL(route.request().url())
    const cursor = url.searchParams.get('cursor')
    if (cursor) cursors.push(cursor)
    // Real API and DB, smaller pages force the frontend to consume next_cursor.
    url.searchParams.set('limit', '2')
    await route.continue({ url: url.toString() })
  })
  await page.goto('/my-materials')
  await page.getByRole('searchbox').fill('Курсорный файл E2E')
  for (const index of [1, 2, 3]) {
    await expect(
      page.getByText(`Курсорный файл E2E ${index}`, { exact: true })
    ).toBeVisible()
  }
  expect(cursors.length).toBeGreaterThan(0)
  expect(new Set(cursors).size).toBe(cursors.length)
})

test('my materials API failure shows an error without catalog fallback', async ({
  page,
  request,
}) => {
  await login(page, request)
  await page.route(`${backend}/api/v1/users/me/materials?**`, (route) =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      json: { detail: 'Личный список недоступен E2E' },
      headers: { 'access-control-allow-origin': '*' },
    })
  )
  await page.goto('/my-materials')
  await expect(
    page
      .getByRole('alert')
      .getByText('Личный список недоступен E2E', { exact: true })
      .first()
  ).toBeVisible({ timeout: 15000 })
  await expect(page.getByRole('switch')).toHaveCount(0)
  await expect(
    page.getByText('Публичный материал 11', { exact: true })
  ).toHaveCount(0)
})

test('my materials edit and confirmed delete persist through real API without changing original bytes', async ({
  page,
  request,
}) => {
  const auth = await login(page, request)
  const headers = { Authorization: `Bearer ${auth.access_token}` }
  const space = await createSpace(
    request,
    auth.access_token,
    'Редактирование и удаление E2E',
    true
  )
  const material = await uploadForDetails(
    request,
    auth.access_token,
    space.id,
    'Оригинал для редактирования E2E'
  )
  const destination = await createSpace(
    request,
    auth.access_token,
    'Перенос материала E2E'
  )
  const originalBytes = await (
    await request.get(`${backend}/materials/${material.id}/file`, { headers })
  ).body()
  const other = await (
    await request.get(`${backend}/__test__/session?other_user=true`)
  ).json()
  const target = await createSpace(
    request,
    other.access_token,
    'Привязка удаляемого материала E2E'
  )
  const otherHeaders = { Authorization: `Bearer ${other.access_token}` }
  expect(
    (
      await request.post(
        `${backend}/spaces/${target.id}/materials/${material.id}`,
        { headers: otherHeaders }
      )
    ).status()
  ).toBe(201)
  const subjects = await (await request.get(`${backend}/subjects`)).json()
  const nextSubject = subjects.find(
    (subject: { id: string }) => subject.id !== material.subject_id
  )
  const updatedTitle = 'Переименованный материал E2E'
  const pageErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.goto('/my-materials')
  await page
    .getByRole('button', {
      name: `Редактировать ${material.title}`,
      exact: true,
    })
    .click()
  const edit = page.getByRole('dialog', {
    name: 'Редактирование материала',
    exact: true,
  })
  await edit
    .getByLabel('Название материала', { exact: true })
    .fill(updatedTitle)
  await edit.getByLabel('Автор(ы) / преподаватель').fill('Новый автор')
  await edit.getByLabel('Целевое пространство').selectOption(destination.id)
  await edit.getByRole('switch', { name: 'Публичность материала' }).click()
  await edit
    .getByLabel('Предмет / раздел', { exact: true })
    .selectOption(nextSubject.id)
  const saved = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/api/v1/materials/${material.id}`) &&
      response.request().method() === 'PATCH'
  )
  await edit.getByRole('button', { name: 'Сохранить', exact: true }).click()
  expect((await saved).status()).toBe(200)
  await expect(edit).toHaveCount(0)
  await page.reload()
  const row = page
    .getByRole('row')
    .filter({ has: page.getByText(updatedTitle, { exact: true }) })
  await expect(row.getByText(nextSubject.name, { exact: true })).toBeVisible()
  const stored = await (
    await request.get(`${backend}/materials?space_id=${destination.id}`, {
      headers,
    })
  ).json()
  expect(stored[0]).toMatchObject({
    id: material.id,
    title: updatedTitle,
    authors: 'Новый автор',
    is_public: !material.is_public,
    subject_id: nextSubject.id,
    user_id: material.user_id,
    space_id: destination.id,
  })
  expect(
    await (
      await request.get(`${backend}/materials?space_id=${space.id}`, {
        headers,
      })
    ).json()
  ).toEqual([])
  expect(
    await (
      await request.get(`${backend}/materials/${material.id}/file`, { headers })
    ).body()
  ).toEqual(originalBytes)

  await row
    .getByRole('button', { name: `Удалить ${updatedTitle}`, exact: true })
    .click()
  const deletion = page.getByRole('alertdialog', { name: 'Удалить материал?' })
  await deletion.getByRole('button', { name: 'Отмена', exact: true }).click()
  await expect(row).toBeVisible()
  expect(
    (
      await request.get(`${backend}/materials/${material.id}/file`, { headers })
    ).status()
  ).toBe(200)
  await row
    .getByRole('button', { name: `Удалить ${updatedTitle}`, exact: true })
    .click()
  const removed = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/materials/${material.id}`) &&
      response.request().method() === 'DELETE'
  )
  await deletion
    .getByRole('button', { name: 'Удалить материал', exact: true })
    .click()
  expect((await removed).status()).toBe(204)
  await expect(deletion).toHaveCount(0)
  await page.reload()
  await expect(page.getByText(updatedTitle, { exact: true })).toHaveCount(0)
  expect(
    (
      await request.get(`${backend}/materials/${material.id}/file`, { headers })
    ).status()
  ).toBe(404)
  const savedMaterials = await (
    await request.get(`${backend}/materials?space_id=${target.id}`, {
      headers: otherHeaders,
    })
  ).json()
  expect(savedMaterials).toHaveLength(1)
  expect(savedMaterials[0]).toMatchObject({
    id: material.id,
    title: updatedTitle,
    user_id: material.user_id,
    space_id: null,
    is_public: false,
  })
  expect(
    await (
      await request.get(`${backend}/materials/${material.id}/file`, {
        headers: otherHeaders,
      })
    ).body()
  ).toEqual(originalBytes)
  expect(pageErrors).toEqual([])
})

test('edit and delete errors preserve the material and allow retry', async ({
  page,
  request,
}) => {
  const auth = await login(page, request)
  const space = await createSpace(
    request,
    auth.access_token,
    'Ошибки изменения материала E2E'
  )
  const material = await uploadForDetails(
    request,
    auth.access_token,
    space.id,
    'Сохранность материала E2E'
  )
  const headers = { Authorization: `Bearer ${auth.access_token}` }
  await page.goto('/my-materials')
  const editPath = `${backend}/api/v1/materials/${material.id}`
  await page.route(editPath, (route) =>
    route.fulfill({
      status: 503,
      headers: { 'access-control-allow-origin': '*' },
      json: { detail: 'Сохранение временно недоступно E2E' },
    })
  )
  await page
    .getByRole('button', {
      name: `Редактировать ${material.title}`,
      exact: true,
    })
    .click()
  const edit = page.getByRole('dialog', {
    name: 'Редактирование материала',
    exact: true,
  })
  await edit
    .getByLabel('Название материала', { exact: true })
    .fill('Несохранённое название E2E')
  await edit.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(edit.locator('form > p[role="alert"]')).toHaveText(
    'Сохранение временно недоступно E2E'
  )
  expect(
    (
      await (
        await request.get(`${backend}/materials?space_id=${space.id}`, {
          headers,
        })
      ).json()
    )[0].title
  ).toBe(material.title)
  await edit.getByRole('button', { name: 'Закрыть редактирование' }).click()
  await page.unroute(editPath)

  const deletePath = `${backend}/materials/${material.id}`
  await page.route(deletePath, (route) =>
    route.fulfill({
      status: 503,
      headers: { 'access-control-allow-origin': '*' },
      json: { detail: 'Удаление временно недоступно E2E' },
    })
  )
  await page
    .getByRole('button', { name: `Удалить ${material.title}`, exact: true })
    .click()
  const deletion = page.getByRole('alertdialog', { name: 'Удалить материал?' })
  await deletion
    .getByRole('button', { name: 'Удалить материал', exact: true })
    .click()
  await expect(deletion.locator('form > p[role="alert"]')).toHaveText(
    'Удаление временно недоступно E2E'
  )
  expect(
    (
      await request.get(`${backend}/materials/${material.id}/file`, { headers })
    ).status()
  ).toBe(200)
  await page.unroute(deletePath)
  await deletion
    .getByRole('button', { name: 'Удалить материал', exact: true })
    .click()
  await expect(deletion).toHaveCount(0)
  expect(
    (
      await request.get(`${backend}/materials/${material.id}/file`, { headers })
    ).status()
  ).toBe(404)
})

test('PDF preview uses authenticated byte ranges and respects hiding on reopen', async ({
  page,
  request,
}) => {
  const auth = await login(page, request)
  const author = await (
    await request.get(`${backend}/__test__/session?other_user=true`)
  ).json()
  const source = await createSpace(
    request,
    author.access_token,
    'Диапазоны PDF E2E',
    true
  )
  const material = await uploadForDetails(
    request,
    author.access_token,
    source.id,
    'Большой PDF с диапазонами E2E',
    process.env.E2E_RANGE_PDF_FIXTURE ?? ''
  )
  const received: { status: number; range?: string; bytes: number }[] = []
  page.on('response', (response) => {
    if (response.url().endsWith(`/catalog/materials/${material.id}/preview`)) {
      received.push({
        status: response.status(),
        range: response.request().headers().range,
        bytes: Number(response.headers()['content-length']),
      })
    }
  })
  await page.goto('/catalog')
  await page.getByRole('searchbox').fill(material.title)
  await page.getByRole('button', { name: material.title, exact: true }).click()
  const dialog = page.getByRole('dialog', {
    name: `Предпросмотр материала: ${material.title}`,
  })
  const firstPage = dialog.getByRole('img', { name: 'Страница 1', exact: true })
  await expect(firstPage).toHaveAttribute('width', /^[1-9]\d*$/)
  expect(received.length).toBeGreaterThan(1)
  expect(
    received.every((part) => part.status === 206 && Boolean(part.range))
  ).toBe(true)
  expect(received.reduce((total, part) => total + part.bytes, 0)).toBeLessThan(
    material.file_size_bytes
  )
  await dialog.getByRole('button', { name: 'Следующая страница' }).click()
  await expect(
    dialog.getByRole('img', { name: 'Страница 2', exact: true })
  ).toHaveAttribute('width', /^[1-9]\d*$/)
  await dialog
    .getByRole('button', { name: 'Закрыть предпросмотр материала' })
    .click()
  const hidden = await request.patch(
    `${backend}/api/v1/materials/${material.id}/privacy`,
    {
      headers: { Authorization: `Bearer ${author.access_token}` },
      data: { is_public: false },
    }
  )
  expect(hidden.status()).toBe(200)
  await page.getByRole('button', { name: material.title, exact: true }).click()
  await expect(dialog.getByRole('alert')).toHaveText(
    'Нет доступа к материалу (403)'
  )
  expect(received.at(-1)?.status).toBe(403)
  expect(auth.user.id).not.toBe(author.user.id)
})

test('public space summary copy is saved as a real TXT material and survives reload', async ({
  page,
  request,
}) => {
  const auth = await login(page, request)
  const author = await (
    await request.get(`${backend}/__test__/session?other_user=true`)
  ).json()
  const source = await createSpace(
    request,
    author.access_token,
    'Источник копии выжимки E2E',
    true
  )
  await uploadForDetails(
    request,
    author.access_token,
    source.id,
    'Лекция для копии выжимки E2E'
  )
  expect(
    (
      await request.post(
        `${backend}/api/v1/spaces/${source.id}/summary/generate`,
        {
          headers: { Authorization: `Bearer ${author.access_token}` },
        }
      )
    ).status()
  ).toBe(200)
  const target = await createSpace(
    request,
    auth.access_token,
    'Мои копии выжимок E2E'
  )
  await page.goto(`/catalog?space_id=${source.id}&preview=space`)
  const preview = page.getByRole('dialog', {
    name: `Предпросмотр: ${source.title}`,
  })
  await preview
    .getByRole('button', { name: 'Скопировать себе', exact: true })
    .click()
  const copied = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/spaces/${target.id}/materials`) &&
      response.request().method() === 'POST'
  )
  await preview
    .getByRole('group', { name: 'Личные пространства' })
    .getByRole('button', { name: target.title, exact: true })
    .click()
  expect((await copied).status()).toBe(201)
  await expect(
    page.getByText('Выжимка скопирована в ваше пространство', { exact: true })
  ).toBeVisible()
  const headers = { Authorization: `Bearer ${auth.access_token}` }
  const items = await (
    await request.get(`${backend}/materials?space_id=${target.id}`, { headers })
  ).json()
  expect(items).toHaveLength(1)
  expect(items[0]).toMatchObject({
    space_id: target.id,
    user_id: auth.user.id,
    file_type: 'txt',
  })
  const file = await request.get(`${backend}/materials/${items[0].id}/file`, {
    headers,
  })
  expect(await file.text()).toContain('Важный тезис.')
  await page.goto('/my-materials')
  await expect(page.getByText(items[0].title, { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByText(items[0].title, { exact: true })).toBeVisible()
})

test('password recovery uses real StudyHub API and gateway with only the provider replaced', async ({
  page,
  request,
}) => {
  const before = await (
    await request.get(`${backend}/__test__/recovery-state`)
  ).json()
  await page.goto('/auth/forgot-password')
  await page
    .getByRole('textbox', { name: 'Электронная почта' })
    .fill('owner@example.test')
  const requested = page.waitForResponse(
    (response) =>
      response.url().endsWith('/auth/password/reset-request') &&
      response.request().method() === 'POST'
  )
  await page
    .getByRole('button', { name: 'Отправить инструкции', exact: true })
    .click()
  expect((await requested).status()).toBe(202)
  await expect(page.getByRole('status')).toContainText(
    'Если аккаунт с такой почтой существует'
  )
  const recovery = await (
    await request.get(`${backend}/__test__/session`)
  ).json()
  const fragment = new URLSearchParams({
    access_token: recovery.access_token,
    refresh_token: recovery.refresh_token,
    token_type: 'bearer',
    type: 'recovery',
    expires_in: '3600',
  })
  await page.goto(`/auth/reset-password#${fragment}`)
  await expect(page.getByLabel('Новый пароль', { exact: true })).toBeVisible()
  await expect(page).toHaveURL(/\/auth\/reset-password$/)
  await page.reload()
  await expect(page.getByLabel('Новый пароль', { exact: true })).toBeVisible()
  const newPassword = 'FrontendRecovery!166'
  await page.getByLabel('Новый пароль', { exact: true }).fill(newPassword)
  await page.getByLabel('Повторите пароль', { exact: true }).fill(newPassword)
  const confirmed = page.waitForResponse(
    (response) =>
      response.url().endsWith('/auth/password/reset-confirm') &&
      response.request().method() === 'POST'
  )
  await page
    .getByRole('button', { name: 'Сохранить пароль', exact: true })
    .click()
  expect((await confirmed).status()).toBe(200)
  await expect(page).toHaveURL(/\/auth\?password=changed$/)
  expect(
    await page.evaluate(() => localStorage.getItem('studyhub-auth-session'))
  ).toBeNull()
  const oldLogin = await request.post(
    `${backend}/auth/v1/token?grant_type=password`,
    {
      data: { email: 'owner@example.test', password: 'E2eOriginal!166' },
    }
  )
  expect(oldLogin.status()).toBe(400)
  await page.getByPlaceholder('Электронная почта').fill('owner@example.test')
  await page.getByPlaceholder('Пароль', { exact: true }).fill(newPassword)
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(
    page.getByRole('heading', { name: 'Последние открытые пространства' })
  ).toBeVisible()
  const after = await (
    await request.get(`${backend}/__test__/recovery-state`)
  ).json()
  expect(after.requests).toBe(before.requests + 1)
  expect(after.updates).toBe(before.updates + 1)
})

test('QA-94 full learning cycle with material reuse', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000)
  const auth = await login(page, request)
  const originalSpace = await createSpace(
    request,
    auth.access_token,
    'QA-94 Источник'
  )
  const spaceTitle = 'QA-94 Цикл обучения'
  const filename = 'qa94-transactions.txt'
  const content = 'Транзакция выполняется целиком или откатывается. QA-94.'

  await page.getByRole('button', { name: 'Пространства', exact: true }).click()
  await page.getByRole('button', { name: 'Создать новое пространство' }).click()
  await page.getByLabel('Название пространства').fill(spaceTitle)
  const created = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/spaces' &&
      response.request().method() === 'POST'
  )
  await page
    .getByRole('button', { name: 'Создать пространство', exact: true })
    .click()
  const spaceResponse = await created
  expect(spaceResponse.status()).toBe(201)
  const space = await spaceResponse.json()

  const upload = await openUpload(page, originalSpace.id, filename, content)
  const uploaded = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/spaces/${originalSpace.id}/materials`) &&
      response.request().method() === 'POST'
  )
  await upload
    .getByRole('button', { name: 'Загрузить материал', exact: true })
    .click()
  const uploadResponse = await uploaded
  expect(uploadResponse.status()).toBe(201)
  const material = await uploadResponse.json()
  await expect(upload).toHaveCount(0)

  const reuse = await openUpload(page, space.id, 'qa94-copy.txt', content)
  await expect(
    reuse.getByText('Файл с таким содержимым уже загружен.')
  ).toBeVisible()
  await reuse
    .getByRole('button', { name: 'Добавить из каталога', exact: true })
    .click()
  await expect(reuse).toHaveCount(0)

  const headers = { Authorization: `Bearer ${auth.access_token}` }
  const linked = await request.get(
    `${backend}/materials?space_id=${space.id}`,
    { headers }
  )
  expect(linked.status()).toBe(200)
  expect(await linked.json()).toMatchObject([
    { id: material.id, title: filename },
  ])

  await page.goto(`/spaces/${space.id}`)
  await expect(
    page.getByRole('heading', { name: spaceTitle, exact: true })
  ).toBeVisible()
  await expect(
    page
      .getByRole('region', { name: 'Материалы пространства' })
      .getByRole('button', { name: filename, exact: true })
  ).toBeVisible()

  const summaryQueued = page.waitForResponse((response) =>
    response.url().endsWith(`/spaces/${space.id}/summary/jobs`)
  )
  await page
    .getByRole('button', { name: 'Сгенерировать выжимку', exact: true })
    .click()
  expect((await summaryQueued).status()).toBe(202)
  await expect(page.getByText('Важный тезис.', { exact: false })).toBeVisible()
  await page.reload()
  await expect(page.getByText('Важный тезис.', { exact: false })).toBeVisible()

  await page
    .getByRole('button', { name: '+ Сгенерировать тест', exact: true })
    .click()
  const settings = page.getByRole('dialog', { name: 'Генерация теста' })
  await settings.getByRole('button', { name: '5', exact: true }).click()
  await settings
    .getByRole('checkbox', { name: 'Множественный выбор' })
    .uncheck()
  await settings
    .getByRole('checkbox', { name: 'Сопоставление элементов' })
    .uncheck()

  const testGenerated = page.waitForResponse((response) =>
    response.url().endsWith(`/spaces/${space.id}/tests/generate`)
  )
  await settings
    .getByRole('button', { name: 'Сгенерировать тест', exact: true })
    .click()
  const testResponse = await testGenerated
  expect(testResponse.status()).toBe(200)
  expect(testResponse.request().postDataJSON()).toMatchObject({
    material_ids: [material.id],
    count: 5,
    types: ['single'],
  })
  await page.getByRole('button', { name: 'Пройти тест', exact: true }).click()

  for (let question = 0; question < 5; question++) {
    await page
      .getByRole('radio', { name: question === 4 ? 'b' : 'a', exact: true })
      .check()
    if (question < 4) {
      await page.getByRole('button', { name: 'Следующий вопрос' }).click()
    }
  }

  await page
    .getByRole('button', { name: 'Завершить тест', exact: true })
    .first()
    .click()
  await page
    .getByRole('dialog', { name: 'Завершить тест?' })
    .getByRole('button', { name: 'Отправить ответы' })
    .click()
  await expect(page).toHaveURL(/\/test-attempts\//)
  await expect(
    page.getByRole('heading', { name: 'Результаты тестирования' })
  ).toBeVisible()
  await expect(page.getByText('8 из 10 баллов', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByText('8 из 10 баллов', { exact: true })).toBeVisible()

  await page.goto('/my-materials')
  await expect(
    page.getByRole('heading', { name: 'Мои материалы' })
  ).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: filename })).toHaveCount(
    1
  )
  await expect(page.getByText('qa94-copy.txt', { exact: true })).toHaveCount(0)
})
