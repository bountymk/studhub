# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: desktop-layout.spec.ts >> 1280×800 >> the other screens and their dialogs fit the desktop viewport
- Location: tests\desktop-layout.spec.ts:196:5

# Error details

```
Test timeout of 60000ms exceeded.
```

```
Error: page.goto: Test timeout of 60000ms exceeded.
Call log:
  - navigating to "http://127.0.0.1:5186/test-attempts/attempt", waiting until "load"

```

# Test source

```ts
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
  193 |       await expectDialogFits(page, page.getByRole('alertdialog'))
  194 |     })
  195 | 
  196 |     test('the other screens and their dialogs fit the desktop viewport', async ({
  197 |       page,
  198 |     }) => {
  199 |       test.setTimeout(60_000)
  200 |       await mockWorkspace(page)
  201 |       const root = page.locator('html')
  202 |       for (const [path, ready] of [
  203 |         [
  204 |           '/auth',
  205 |           page.getByRole('button', { name: 'Войти', exact: true }).first(),
  206 |         ],
  207 |         [
  208 |           '/auth/forgot-password',
  209 |           page.getByRole('heading', { name: 'Восстановление пароля' }),
  210 |         ],
  211 |         ['/auth/reset-password', page.getByRole('alert')],
  212 |         ['/catalog', page.getByRole('heading', { name: 'Общий каталог' })],
  213 |         [
  214 |           `/catalog?space_id=${space.id}`,
  215 |           page.getByRole('button', { name: /^Лекция 1 —/ }),
  216 |         ],
  217 |         [
  218 |           '/spaces',
  219 |           page.getByRole('heading', { name: 'Ваши предметные пространства' }),
  220 |         ],
  221 |         [
  222 |           `/spaces/${space.id}`,
  223 |           page.getByRole('heading', { name: space.title }),
  224 |         ],
  225 |         [
  226 |           `/tests/${quiz.id}`,
  227 |           page.getByRole('button', { name: 'Завершить тест' }).first(),
  228 |         ],
  229 |         ['/test-attempts/attempt', page.getByText('Хороший результат!')],
  230 |       ] as const) {
  231 |         await test.step(path, async () => {
> 232 |           await page.goto(path)
      |                      ^ Error: page.goto: Test timeout of 60000ms exceeded.
  233 |           await expect(ready).toBeVisible()
  234 |           await expectNoHorizontalScroll(root)
  235 |         })
  236 |       }
  237 | 
  238 |       await page.goto('/spaces')
  239 |       await page
  240 |         .getByRole('button', { name: 'Создать новое пространство' })
  241 |         .click()
  242 |       await expectDialogFits(page, page.getByRole('dialog'))
  243 |       await page.keyboard.press('Escape')
  244 |       await page
  245 |         .getByRole('button', { name: 'Добавить публичное пространство' })
  246 |         .click()
  247 |       const publicSpaces = page.getByRole('dialog')
  248 |       await expectDialogFits(page, publicSpaces)
  249 |       await publicSpaces.getByRole('button', { name: 'Закрыть' }).click()
  250 | 
  251 |       await page.goto(`/spaces/${space.id}`)
  252 |       await page.getByRole('button', { name: '+ Сгенерировать тест' }).click()
  253 |       const generation = page.getByRole('dialog', { name: 'Генерация теста' })
  254 |       await expectDialogFits(page, generation)
  255 |       await expect(
  256 |         generation.getByRole('button', {
  257 |           name: 'Сгенерировать тест',
  258 |           exact: true,
  259 |         })
  260 |       ).toBeInViewport()
  261 |       if (viewport.height < 1000) {
  262 |         const bounds = await generation.boundingBox()
  263 |         expect(bounds!.y + bounds!.height / 2).toBeCloseTo(
  264 |           viewport.height / 2,
  265 |           0
  266 |         )
  267 |       }
  268 | 
  269 |       await page.goto(`/tests/${quiz.id}`)
  270 |       await page.getByRole('button', { name: 'Завершить тест' }).first().click()
  271 |       await expectDialogFits(page, page.getByRole('dialog'))
  272 |     })
  273 |   })
  274 | }
  275 | 
```