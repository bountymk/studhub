import { expect, test, type Locator } from '@playwright/test'

const user = '084b2804-5c45-461f-af6d-2dfb6b846247'
const titles = ['Математика', 'Компьютерные науки', 'Биология', 'Физика', 'Английский язык']
const counts = [34, 34, 46, 33, 28]
const subjects = titles.map((name, i) => ({ id: 's' + i, name }))
const originalSpaces = titles.map((title, i) => ({
  id: 'space-' + i, title, subject_id: subjects[i].id, user_id: user,
  created_at: '2026-12-0' + (i + 1) + 'T11:00:00Z', is_public: false,
}))

async function bounds(locator: Locator, expected: number[]) {
  const box = await locator.boundingBox()
  expect(box).not.toBeNull()
  for (const [i, key] of ['x', 'y', 'width', 'height'].entries()) {
    expect(Math.abs(box![key as keyof typeof box] - expected[i]), key).toBeLessThanOrEqual(4)
  }
}

for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 1280, height: 800 }]) {
  test('matches spaces references and contains menus and dialogs at ' + viewport.width, async ({ page }, info) => {
    await page.setViewportSize(viewport)
    await page.addInitScript((id) => {
      localStorage.setItem('studyhub-auth-session', JSON.stringify({
        access_token: 'spaces-test-token', refresh_token: 'spaces-test-refresh',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: { id, email: 'ivan@example.test', user_metadata: {} },
      }))
      localStorage.setItem('studyhub:user-name:' + id, 'Иван Иванов')
    }, user)

    let spaces = originalSpaces.map((space) => ({ ...space }))
    const mutations: string[] = []
    await page.route('**/backend/**', async (route) => {
      const url = new URL(route.request().url())
      const path = url.pathname.replace(/^\/backend/, '')
      const method = route.request().method()
      const current = spaces.find((space) => path === '/spaces/' + space.id)
      if (current && method === 'PATCH') {
        mutations.push(method)
        current.title = route.request().postDataJSON().title
        return route.fulfill({ json: current })
      }
      if (current && method === 'DELETE') {
        mutations.push(method)
        spaces = spaces.filter((space) => space !== current)
        return route.fulfill({ status: 204 })
      }
      if (current) {
        return route.fulfill({ json: { ...current, materials: { items: [], total: 33, limit: 50, offset: 0 }, tests: Array.from({ length: 4 }, (_, i) => ({ id: 'test-' + i })) } })
      }
      if (path === '/spaces') return route.fulfill({ json: spaces })
      if (path === '/spaces/subscribed' || path === '/spaces/public') return route.fulfill({ json: [] })
      if (path === '/subjects') return route.fulfill({ json: subjects })
      if (path === '/materials') {
        const pos = originalSpaces.findIndex(({ id }) => id === url.searchParams.get('space_id'))
        const files = Array.from({ length: counts[pos] ?? 0 }, (_, i) => ({ id: 'material-' + i, space_id: url.searchParams.get('space_id') }))
        return route.fulfill({ json: files })
      }
      return route.fulfill({ json: [] })
    })

    await page.goto('/spaces')
    const create = page.getByRole('button', { name: /Создать новое.*пространство/ })
    const addPublic = page.getByRole('button', { name: /Добавить.*публичное пространство/ })
    const physics = page.getByRole('article').filter({ has: page.getByRole('button', { name: 'Открыть пространство: Физика' }) })
    await expect(physics).toContainText('33 файла')
    await expect(page.getByPlaceholder('Поиск')).toBeVisible()
    await expect(page.getByRole('article')).toHaveCount(5)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width)

    if (viewport.width === 1920) {
      await bounds(create, [284, 145, 309, 175])
      await bounds(addPublic, [609, 145, 309, 175])
      await bounds(physics, [284, 340, 309, 175])
      await page.screenshot({ path: info.outputPath('spaces.png') })
    }

    await create.click()
    await expect(page.getByRole('dialog', { name: 'Создание пространства' })).toBeVisible()
    await page.getByRole('button', { name: 'Закрыть' }).click()
    await addPublic.click()
    await expect(page.getByRole('dialog', { name: 'Добавление публичного пространства' })).toBeVisible()
    await page.getByRole('button', { name: 'Закрыть' }).click()
    await page.getByPlaceholder('Поиск').fill('фИзи')
    await expect(page.getByRole('article')).toHaveCount(1)
    await page.getByPlaceholder('Поиск').clear()
    await expect(page.getByRole('article')).toHaveCount(5)

    const biology = page.getByRole('button', { name: 'Действия для Биология' })
    await biology.click()
    const menu = page.getByRole('button', { name: 'Переименовать' }).locator('..')
    const menuBox = (await menu.boundingBox())!
    expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(viewport.width)
    await page.keyboard.press('Escape')

    const trigger = page.getByRole('button', { name: 'Действия для Физика' })
    await trigger.click()
    if (viewport.width === 1920) {
      await bounds(menu, [439, 507, 198, 89])
      await page.screenshot({ path: info.outputPath('spaces-menu.png') })
    }
    await page.getByRole('button', { name: 'Переименовать' }).click()
    const rename = page.getByRole('dialog', { name: 'Переименовать пространство' })
    await expect(rename.getByRole('textbox')).toBeFocused()
    await expect(rename.getByRole('textbox')).toHaveValue('Физика')
    if (viewport.width === 1920) {
      await bounds(rename, [699, 339, 522, 298])
      await page.screenshot({ path: info.outputPath('spaces-rename.png') })
    }
    await rename.getByRole('button', { name: 'Отмена' }).click()
    await expect(trigger).toBeFocused()
    await trigger.click()
    await page.getByRole('button', { name: 'Удалить', exact: true }).click()
    const deletion = page.getByRole('dialog', { name: 'Удалить пространство?' })
    await expect(deletion).toContainText('33 файла • 4 теста')
    await expect(deletion).toContainText('Материалы без других привязок могут быть удалены')
    const button = deletion.getByRole('button', { name: 'Удалить пространство' })
    await expect(button).toBeEnabled()
    const box = (await button.boundingBox())!
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width)
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height)
    if (viewport.width === 1920) {
      await bounds(deletion, [675, 309, 570, 400])
      await page.screenshot({ path: info.outputPath('spaces-delete.png') })
    }
    await deletion.getByRole('button', { name: 'Отмена' }).click()
    expect(mutations).toEqual([])

    await trigger.click()
    await page.getByRole('button', { name: 'Переименовать' }).click()
    await rename.getByRole('textbox').fill('Новая физика')
    await rename.getByRole('button', { name: 'Сохранить' }).click()
    const renamed = page.getByRole('button', { name: 'Действия для Новая физика' })
    await renamed.click()
    await page.getByRole('button', { name: 'Удалить', exact: true }).click()
    await button.click()
    await expect(renamed).toHaveCount(0)
    expect(mutations).toEqual(['PATCH', 'DELETE'])
  })
}
