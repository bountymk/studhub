# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: desktop-layout.spec.ts >> 1920×1080 >> the other screens and their dialogs fit the desktop viewport
- Location: tests\desktop-layout.spec.ts:196:5

# Error details

```
Error: Test timeout of 30000ms exceeded
```

# Page snapshot

```yaml
- generic [ref=f5e3]:
  - complementary [ref=f5e4]:
    - button "STUDHUB — главная" [ref=f5e5] [cursor=pointer]: STUDHUB
    - navigation "Основная навигация" [ref=f5e6]:
      - button "Главная" [ref=f5e7] [cursor=pointer]
      - button "Каталог" [ref=f5e12] [cursor=pointer]
      - button "Пространства" [ref=f5e19] [cursor=pointer]
    - button "Загрузить материал" [ref=f5e24] [cursor=pointer]
  - main [ref=f5e27]:
    - generic [ref=f5e28]:
      - searchbox "Поиск по документам и предметам" [ref=f5e33]
      - button "Профиль пользователя АлександрАлександрАлександрАлександрАлександрАлександрАлександрАлександрАлександрАлександрАлександрАлександрАлександрАлександрАлександрАлександрАлександрАлександрАлександрАлександр" [ref=f5e35] [cursor=pointer]:
        - generic [ref=f5e36]: АЛ
    - generic [ref=f5e37]:
      - heading "Ваши предметные пространства" [level=1] [ref=f5e38]
      - generic [ref=f5e39]:
        - button "Создать новое пространство" [ref=f5e40] [cursor=pointer]
        - button "Добавить публичное пространство" [ref=f5e44] [cursor=pointer]
        - article [ref=f5e50]:
          - 'button "Открыть пространство: Квантовая физика" [ref=f5e51] [cursor=pointer]':
            - generic "Квантовая физика" [ref=f5e58]
          - generic [ref=f5e59]:
            - generic [ref=f5e60]: 18 файлов
            - button "Действия для Квантовая физика" [ref=f5e64] [cursor=pointer]
```

# Test source

```ts
  19  |   subject_name: subject.name,
  20  |   user_id: userId,
  21  |   title: `Лекция ${index + 1} — ${'Термодинамика и статистическая физика '.repeat(3)}`,
  22  |   authors: 'Александр Александрович Александров, Николай Николаевич Николаев',
  23  |   file_type: 'docx',
  24  |   is_public: true,
  25  |   created_at: date,
  26  |   added_at: date,
  27  |   additions_count: 12,
  28  |   links_count: 6,
  29  |   copies_count: 6,
  30  | }))
  31  | const quiz = {
  32  |   id: 'physics-test',
  33  |   space_id: space.id,
  34  |   title: 'Тест по физике',
  35  |   questions: [
  36  |     {
  37  |       id: 'question',
  38  |       type: 'single',
  39  |       prompt: 'Что измеряется в джоулях?',
  40  |       options: [{ id: 'energy', text: 'Энергия' }],
  41  |     },
  42  |   ],
  43  | }
  44  | 
  45  | async function mockWorkspace(page: Page) {
  46  |   await page.addInitScript((id) => {
  47  |     localStorage.setItem(
  48  |       'studyhub-auth-session',
  49  |       JSON.stringify({
  50  |         access_token: 'desktop-test-token',
  51  |         refresh_token: 'desktop-test-refresh',
  52  |         expires_at: Math.floor(Date.now() / 1000) + 3600,
  53  |         user: { id, email: 'desktop@example.test', user_metadata: {} },
  54  |       })
  55  |     )
  56  |     localStorage.setItem(`studyhub:user-name:${id}`, 'Александр'.repeat(20))
  57  |   }, userId)
  58  | 
  59  |   const responses: Record<string, unknown> = {
  60  |     '/subjects': [subject],
  61  |     '/spaces': [space],
  62  |     '/spaces/public': [space],
  63  |     '/spaces/subscribed': [],
  64  |     [`/spaces/${space.id}`]: { ...space, tests: [], space_summary: null },
  65  |     '/materials': materials,
  66  |     '/api/v1/materials': { items: materials, total: materials.length },
  67  |     '/api/v1/users/me/materials': {
  68  |       items: materials,
  69  |       has_more: false,
  70  |       next_cursor: null,
  71  |     },
  72  |     '/materials/file-5/preview': { text: 'Текст учебного материала' },
  73  |     '/api/v1/catalog/materials/file-5/preview-structure': {
  74  |       status: 'ready',
  75  |       page_count: 1,
  76  |       sections: [],
  77  |     },
  78  |     '/materials/upload-options': {
  79  |       max_size_bytes: 20 * 1024 * 1024,
  80  |       allowed_extensions: ['pdf', 'docx', 'txt'],
  81  |     },
  82  |     '/api/v1/dashboard': {
  83  |       spaces: [
  84  |         {
  85  |           ...space,
  86  |           is_own: true,
  87  |           subject_name: subject.name,
  88  |           materials_count: materials.length,
  89  |           last_activity_at: date,
  90  |         },
  91  |       ],
  92  |       recent_materials: materials,
  93  |     },
  94  |     [`/api/v1/tests/${quiz.id}`]: quiz,
  95  |     '/api/v1/test-attempts/attempt': {
  96  |       id: 'attempt',
  97  |       test_id: quiz.id,
  98  |       result: { fraction: 1, points: 1, max_points: 1, review: [] },
  99  |     },
  100 |   }
  101 |   await page.route(`${backend}/**`, async (route) => {
  102 |     const request = route.request()
  103 |     const headers = {
  104 |       'access-control-allow-origin': '*',
  105 |       'access-control-allow-headers': 'authorization, content-type',
  106 |     }
  107 |     if (request.method() === 'OPTIONS') {
  108 |       return route.fulfill({ status: 204, headers })
  109 |     }
  110 |     const path = new URL(request.url()).pathname
  111 |     await route.fulfill({ headers, json: responses[path] ?? [] })
  112 |   })
  113 | }
  114 | 
  115 | async function expectNoHorizontalScroll(element: Locator) {
  116 |   await expect(element).toBeVisible()
  117 |   await expect
  118 |     .poll(() => element.evaluate((node) => node.scrollWidth - node.clientWidth))
> 119 |     .toBeLessThanOrEqual(1)
      |      ^ Error: Test timeout of 30000ms exceeded
  120 | }
  121 | 
  122 | async function expectDialogFits(page: Page, dialog: Locator) {
  123 |   await expect(dialog).toBeInViewport({ ratio: 0.99 })
  124 |   await expectNoHorizontalScroll(dialog)
  125 |   await expect
  126 |     .poll(() =>
  127 |       page.locator('html').evaluate((node) => getComputedStyle(node).overflowY)
  128 |     )
  129 |     .toBe('hidden')
  130 | }
  131 | 
  132 | for (const viewport of [
  133 |   { width: 1920, height: 1080 },
  134 |   { width: 1440, height: 900 },
  135 |   { width: 1280, height: 800 },
  136 | ]) {
  137 |   test.describe(`${viewport.width}×${viewport.height}`, () => {
  138 |     test.use({ viewport })
  139 | 
  140 |     test('dashboard and material inventory keep the table actions reachable', async ({
  141 |       page,
  142 |     }) => {
  143 |       await mockWorkspace(page)
  144 |       const root = page.locator('html')
  145 |       await page.goto('/')
  146 |       const table = page.getByRole('table', {
  147 |         name: 'Последние учебные материалы',
  148 |       })
  149 |       await expectNoHorizontalScroll(table.locator('..'))
  150 |       await expectNoHorizontalScroll(root)
  151 |       await page.mouse.move(700, 600)
  152 |       await page.mouse.wheel(0, 360)
  153 |       await expect
  154 |         .poll(() => page.evaluate(() => window.scrollY))
  155 |         .toBeGreaterThan(0)
  156 |       const material = table.getByRole('button', { name: /^Лекция 5 —/ })
  157 |       await material.scrollIntoViewIfNeeded()
  158 |       const background = await table.boundingBox()
  159 |       const scrollY = await page.evaluate(() => window.scrollY)
  160 |       await material.click()
  161 |       const preview = page.getByRole('dialog')
  162 |       await expectDialogFits(page, preview)
  163 |       expect((await table.boundingBox())?.width).toBe(background?.width)
  164 |       await page.mouse.move(20, 600)
  165 |       await page.mouse.wheel(0, 300)
  166 |       await page.keyboard.press('Escape')
  167 |       await expect(preview).toHaveCount(0)
  168 |       await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scrollY)
  169 | 
  170 |       await page.goto('/my-materials')
  171 |       const inventory = page.getByRole('region', {
  172 |         name: 'Список моих материалов',
  173 |       })
  174 |       const edit = inventory.getByRole('button', {
  175 |         name: /^Редактировать Лекция 1 —/,
  176 |       })
  177 |       await expect(edit).toBeVisible()
  178 |       await expectNoHorizontalScroll(inventory)
  179 |       await expectNoHorizontalScroll(root)
  180 |       await expect(edit).toBeInViewport({ ratio: 1 })
  181 |       await edit.click()
  182 |       const editDialog = page.getByRole('dialog')
  183 |       await expectDialogFits(page, editDialog)
  184 |       await editDialog
  185 |         .getByRole('button', { name: 'Закрыть редактирование' })
  186 |         .click()
  187 |       const deleteLast = inventory.getByRole('button', {
  188 |         name: /^Удалить Лекция 18 —/,
  189 |       })
  190 |       await deleteLast.scrollIntoViewIfNeeded()
  191 |       await expect(deleteLast).toBeInViewport({ ratio: 1 })
  192 |       await deleteLast.click()
  193 |       await expectDialogFits(page, page.getByRole('dialog'))
  194 |     })
  195 | 
  196 |     test('the other screens and their dialogs fit the desktop viewport', async ({
  197 |       page,
  198 |     }) => {
  199 |       await mockWorkspace(page)
  200 |       const root = page.locator('html')
  201 |       for (const [path, ready] of [
  202 |         [
  203 |           '/auth',
  204 |           page.getByRole('button', { name: 'Войти', exact: true }).first(),
  205 |         ],
  206 |         [
  207 |           '/auth/forgot-password',
  208 |           page.getByRole('heading', { name: 'Восстановление пароля' }),
  209 |         ],
  210 |         ['/auth/reset-password', page.getByRole('alert')],
  211 |         ['/catalog', page.getByRole('heading', { name: 'Общий каталог' })],
  212 |         [
  213 |           `/catalog?space_id=${space.id}`,
  214 |           page.getByRole('button', { name: /^Лекция 1 —/ }),
  215 |         ],
  216 |         [
  217 |           '/spaces',
  218 |           page.getByRole('heading', { name: 'Ваши предметные пространства' }),
  219 |         ],
```