# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: spaces.spec.ts >> matches spaces references and contains menus and dialogs at 1920
- Location: docker-smoke\spaces.spec.ts:21:3

# Error details

```
Error: height

expect(received).toBeLessThanOrEqual(expected)

Expected: <= 4
Received:    6
```

# Page snapshot

```yaml
- generic [ref=e2]:
  - generic [ref=e3]:
    - complementary [ref=e4]:
      - button "STUDHUB — главная" [ref=e5] [cursor=pointer]: STUDHUB
      - navigation "Основная навигация" [ref=e6]:
        - button "Главная" [ref=e7] [cursor=pointer]
        - button "Каталог" [ref=e12] [cursor=pointer]
        - button "Пространства" [ref=e19] [cursor=pointer]
      - button "Загрузить материал" [ref=e24] [cursor=pointer]
    - main [ref=e27]:
      - generic [ref=e28]:
        - searchbox "Поиск по документам и предметам" [ref=e33]
        - button "Профиль пользователя Иван Иванов" [ref=e35] [cursor=pointer]:
          - generic [ref=e36]: ИИ
      - generic [ref=e37]:
        - heading "Ваши предметные пространства" [level=1] [ref=e38]
        - generic [ref=e39]:
          - button [ref=e40] [cursor=pointer]:
            - generic [ref=e43]: Создать новоепространство
          - button [ref=e44] [cursor=pointer]:
            - generic [ref=e49]: Добавитьпубличное пространство
          - article [ref=e50]:
            - 'button "Открыть пространство: Математика" [ref=e51] [cursor=pointer]':
              - generic "Математика" [ref=e58]
            - generic [ref=e59]:
              - generic [ref=e60]: 34 файла
              - button "Действия для Математика" [ref=e63] [cursor=pointer]
          - article [ref=e68]:
            - 'button "Открыть пространство: Компьютерные науки" [ref=e69] [cursor=pointer]':
              - generic "Компьютерные науки" [ref=e73]
            - generic [ref=e74]:
              - generic [ref=e75]: 34 файла
              - button "Действия для Компьютерные науки" [ref=e78] [cursor=pointer]
          - article [ref=e83]:
            - 'button "Открыть пространство: Биология" [ref=e84] [cursor=pointer]':
              - generic "Биология" [ref=e99]
            - generic [ref=e100]:
              - generic [ref=e101]: 46 файлов
              - button "Действия для Биология" [ref=e104] [cursor=pointer]
          - article [ref=e109]:
            - 'button "Открыть пространство: Физика" [ref=e110] [cursor=pointer]':
              - generic "Физика" [ref=e117]
            - generic [ref=e118]:
              - generic [ref=e119]: 33 файла
              - button "Действия для Физика" [ref=e122] [cursor=pointer]
          - article [ref=e127]:
            - 'button "Открыть пространство: Английский язык" [ref=e128] [cursor=pointer]':
              - generic [ref=e130]: A B
              - generic "Английский язык" [ref=e132]
            - generic [ref=e133]:
              - generic [ref=e134]: 28 файлов
              - button "Действия для Английский язык" [ref=e137] [cursor=pointer]
  - dialog "Переименовать пространство" [ref=e142]:
    - generic [ref=e143]:
      - banner [ref=e144]:
        - heading "Переименовать пространство" [level=2] [ref=e145]
        - button "Закрыть" [ref=e146] [cursor=pointer]
      - generic [ref=e151]:
        - text: Название пространства
        - textbox "Название пространства От 2 до 80 символов" [active] [ref=e152]: Физика
        - generic [ref=e153]: От 2 до 80 символов
      - contentinfo [ref=e154]:
        - button "Отмена" [ref=e155] [cursor=pointer]
        - button "Сохранить" [ref=e156] [cursor=pointer]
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
> 16  |     expect(Math.abs(box![key as keyof typeof box] - expected[i]), key).toBeLessThanOrEqual(4)
      |                                                                        ^ Error: height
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
  63  |     await page.goto('/spaces')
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
  79  |     await create.click()
  80  |     await expect(page.getByRole('dialog', { name: 'Создание пространства' })).toBeVisible()
  81  |     await page.getByRole('button', { name: 'Закрыть' }).click()
  82  |     await addPublic.click()
  83  |     await expect(page.getByRole('dialog', { name: 'Добавление публичного пространства' })).toBeVisible()
  84  |     await page.getByRole('button', { name: 'Закрыть' }).click()
  85  |     await page.getByPlaceholder('Поиск').fill('фИзи')
  86  |     await expect(page.getByRole('article')).toHaveCount(1)
  87  |     await page.getByPlaceholder('Поиск').clear()
  88  |     await expect(page.getByRole('article')).toHaveCount(5)
  89  | 
  90  |     const biology = page.getByRole('button', { name: 'Действия для Биология' })
  91  |     await biology.click()
  92  |     const menu = page.getByRole('button', { name: 'Переименовать' }).locator('..')
  93  |     const menuBox = (await menu.boundingBox())!
  94  |     expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(viewport.width)
  95  |     await page.keyboard.press('Escape')
  96  | 
  97  |     const trigger = page.getByRole('button', { name: 'Действия для Физика' })
  98  |     await trigger.click()
  99  |     if (viewport.width === 1920) {
  100 |       await bounds(menu, [439, 507, 198, 89])
  101 |       await page.screenshot({ path: info.outputPath('spaces-menu.png') })
  102 |     }
  103 |     await page.getByRole('button', { name: 'Переименовать' }).click()
  104 |     const rename = page.getByRole('dialog', { name: 'Переименовать пространство' })
  105 |     await expect(rename.getByRole('textbox')).toBeFocused()
  106 |     await expect(rename.getByRole('textbox')).toHaveValue('Физика')
  107 |     if (viewport.width === 1920) {
  108 |       await bounds(rename, [699, 339, 522, 298])
  109 |       await page.screenshot({ path: info.outputPath('spaces-rename.png') })
  110 |     }
  111 |     await rename.getByRole('button', { name: 'Отмена' }).click()
  112 |     await expect(trigger).toBeFocused()
  113 |     await trigger.click()
  114 |     await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  115 |     const deletion = page.getByRole('dialog', { name: 'Удалить пространство?' })
  116 |     await expect(deletion).toContainText('33 файла • 4 теста')
```