# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: spaces.spec.ts >> matches spaces references and contains menus and dialogs at 1920
- Location: docker-smoke\spaces.spec.ts:21:3

# Error details

```
Error: page.goto: net::ERR_CONNECTION_TIMED_OUT at http://127.0.0.1:5173/spaces
Call log:
  - navigating to "http://127.0.0.1:5173/spaces", waiting until "load"

```

# Page snapshot

```yaml
- generic [ref=e3]:
  - generic [ref=e6]:
    - heading "Не удается получить доступ к сайту" [level=1] [ref=e7]
    - paragraph [ref=e8]:
      - text: Превышено время ожидания ответа от сайта
      - strong [ref=e9]: 127.0.0.1
      - text: .
    - generic [ref=e10]:
      - paragraph [ref=e11]: "Попробуйте сделать следующее:"
      - list [ref=e12]:
        - listitem [ref=e13]: Проверьте подключение к интернету.
        - listitem [ref=e14]:
          - link "Проверьте настройки прокси-сервера и брандмауэра" [ref=e15] [cursor=pointer]:
            - /url: "#buttons"
          - text: .
        - listitem [ref=e16]:
          - link "Выполните диагностику сети в Windows" [ref=e17] [cursor=pointer]:
            - /url: javascript:diagnoseErrors()
    - generic [ref=e18]: ERR_CONNECTION_TIMED_OUT
  - generic [ref=e19]:
    - button "Перезагрузить" [ref=e21] [cursor=pointer]
    - button "Сведения" [ref=e22] [cursor=pointer]
```

# Test source

```ts
  1   | import { expect, test, type Locator } from '@playwright/test'
  2   | 
  3   | const user = '084b2804-5c45-461f-af6d-2dfb6b846247'
  4   | const titles = ['Математика', 'Компьютерные науки', 'Биология', 'Физика', 'Английский язык']
  5   | const counts = [34, 34, 46, 33, 28]
  6   | const subjects = titles.map((name, i) => ({ id: 's' + i, name }))
  7   | const originalSpaces = titles.map((title, i) => ({
  8   |   id: 'space-' + i, title, subject_id: subjects[i].id, user_id: user,
  9   |   created_at: '2026-12-0' + (i + 1) + 'T11:00:00Z', is_public: false,
  10  | }))
  11  | 
  12  | async function bounds(locator: Locator, expected: number[]) {
  13  |   const box = await locator.boundingBox()
  14  |   expect(box).not.toBeNull()
  15  |   for (const [i, key] of ['x', 'y', 'width', 'height'].entries()) {
  16  |     expect(Math.abs(box![key as keyof typeof box] - expected[i]), key).toBeLessThanOrEqual(4)
  17  |   }
  18  | }
  19  | 
  20  | for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 1280, height: 800 }]) {
  21  |   test('matches spaces references and contains menus and dialogs at ' + viewport.width, async ({ page }, info) => {
  22  |     await page.setViewportSize(viewport)
  23  |     await page.addInitScript((id) => {
  24  |       localStorage.setItem('studyhub-auth-session', JSON.stringify({
  25  |         access_token: 'spaces-test-token', refresh_token: 'spaces-test-refresh',
  26  |         expires_at: Math.floor(Date.now() / 1000) + 3600,
  27  |         user: { id, email: 'ivan@example.test', user_metadata: {} },
  28  |       }))
  29  |       localStorage.setItem('studyhub:user-name:' + id, 'Иван Иванов')
  30  |     }, user)
  31  | 
  32  |     let spaces = originalSpaces.map((space) => ({ ...space }))
  33  |     const mutations: string[] = []
  34  |     await page.route('**/backend/**', async (route) => {
  35  |       const url = new URL(route.request().url())
  36  |       const path = url.pathname.replace(/^\/backend/, '')
  37  |       const method = route.request().method()
  38  |       const current = spaces.find((space) => path === '/spaces/' + space.id)
  39  |       if (current && method === 'PATCH') {
  40  |         mutations.push(method)
  41  |         current.title = route.request().postDataJSON().title
  42  |         return route.fulfill({ json: current })
  43  |       }
  44  |       if (current && method === 'DELETE') {
  45  |         mutations.push(method)
  46  |         spaces = spaces.filter((space) => space !== current)
  47  |         return route.fulfill({ status: 204 })
  48  |       }
  49  |       if (current) {
  50  |         return route.fulfill({ json: { ...current, materials: { items: [], total: 33, limit: 50, offset: 0 }, tests: Array.from({ length: 4 }, (_, i) => ({ id: 'test-' + i })) } })
  51  |       }
  52  |       if (path === '/spaces') return route.fulfill({ json: spaces })
  53  |       if (path === '/spaces/subscribed' || path === '/spaces/public') return route.fulfill({ json: [] })
  54  |       if (path === '/subjects') return route.fulfill({ json: subjects })
  55  |       if (path === '/materials') {
  56  |         const pos = originalSpaces.findIndex(({ id }) => id === url.searchParams.get('space_id'))
  57  |         const files = Array.from({ length: counts[pos] ?? 0 }, (_, i) => ({ id: 'material-' + i, space_id: url.searchParams.get('space_id') }))
  58  |         return route.fulfill({ json: files })
  59  |       }
  60  |       return route.fulfill({ json: [] })
  61  |     })
  62  | 
> 63  |     await page.goto('/spaces')
      |                ^ Error: page.goto: net::ERR_CONNECTION_TIMED_OUT at http://127.0.0.1:5173/spaces
  64  |     const create = page.getByRole('button', { name: /Создать новое.*пространство/ })
  65  |     const addPublic = page.getByRole('button', { name: /Добавить.*публичное пространство/ })
  66  |     const physics = page.getByRole('article').filter({ has: page.getByRole('button', { name: 'Открыть пространство: Физика' }) })
  67  |     await expect(physics).toContainText('33 файла')
  68  |     await expect(page.getByPlaceholder('Поиск')).toBeVisible()
  69  |     await expect(page.getByRole('article')).toHaveCount(5)
  70  |     expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width)
  71  | 
  72  |     if (viewport.width === 1920) {
  73  |       await bounds(create, [284, 145, 309, 175])
  74  |       await bounds(addPublic, [609, 145, 309, 175])
  75  |       await bounds(physics, [284, 340, 309, 175])
  76  |       await page.screenshot({ path: info.outputPath('spaces.png') })
  77  |     }
  78  | 
  79  |     const biology = page.getByRole('button', { name: 'Действия для Биология' })
  80  |     await biology.click()
  81  |     const menu = page.getByRole('button', { name: 'Переименовать' }).locator('..')
  82  |     const menuBox = (await menu.boundingBox())!
  83  |     expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(viewport.width)
  84  |     await page.keyboard.press('Escape')
  85  | 
  86  |     const trigger = page.getByRole('button', { name: 'Действия для Физика' })
  87  |     await trigger.click()
  88  |     if (viewport.width === 1920) {
  89  |       await bounds(menu, [439, 507, 198, 89])
  90  |       await page.screenshot({ path: info.outputPath('spaces-menu.png') })
  91  |     }
  92  |     await page.getByRole('button', { name: 'Переименовать' }).click()
  93  |     const rename = page.getByRole('dialog', { name: 'Переименовать пространство' })
  94  |     await expect(rename.getByRole('textbox')).toBeFocused()
  95  |     await expect(rename.getByRole('textbox')).toHaveValue('Физика')
  96  |     if (viewport.width === 1920) {
  97  |       await bounds(rename, [699, 339, 522, 298])
  98  |       await page.screenshot({ path: info.outputPath('spaces-rename.png') })
  99  |     }
  100 |     await rename.getByRole('button', { name: 'Отмена' }).click()
  101 |     await expect(trigger).toBeFocused()
  102 |     await trigger.click()
  103 |     await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  104 |     const deletion = page.getByRole('dialog', { name: 'Удалить пространство?' })
  105 |     await expect(deletion).toContainText('33 файла • 4 теста')
  106 |     await expect(deletion).toContainText('Материалы без других привязок могут быть удалены')
  107 |     const button = deletion.getByRole('button', { name: 'Удалить пространство' })
  108 |     await expect(button).toBeEnabled()
  109 |     const box = (await button.boundingBox())!
  110 |     expect(box.x + box.width).toBeLessThanOrEqual(viewport.width)
  111 |     expect(box.y + box.height).toBeLessThanOrEqual(viewport.height)
  112 |     if (viewport.width === 1920) {
  113 |       await bounds(deletion, [675, 309, 570, 400])
  114 |       await page.screenshot({ path: info.outputPath('spaces-delete.png') })
  115 |     }
  116 |     await deletion.getByRole('button', { name: 'Отмена' }).click()
  117 |     expect(mutations).toEqual([])
  118 | 
  119 |     await trigger.click()
  120 |     await page.getByRole('button', { name: 'Переименовать' }).click()
  121 |     await rename.getByRole('textbox').fill('Новая физика')
  122 |     await rename.getByRole('button', { name: 'Сохранить' }).click()
  123 |     const renamed = page.getByRole('button', { name: 'Действия для Новая физика' })
  124 |     await renamed.click()
  125 |     await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  126 |     await button.click()
  127 |     await expect(renamed).toHaveCount(0)
  128 |     expect(mutations).toEqual(['PATCH', 'DELETE'])
  129 |   })
  130 | }
  131 | 
```