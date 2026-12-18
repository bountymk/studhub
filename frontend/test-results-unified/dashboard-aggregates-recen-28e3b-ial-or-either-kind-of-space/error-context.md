# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: dashboard.spec.ts >> aggregates recent data and opens a material or either kind of space
- Location: tests\dashboard.spec.ts:106:1

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByText('Загрузка дашборда…')
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByText('Загрузка дашборда…') with timeout 5000ms
  - waiting for getByText('Загрузка дашборда…')

```

```yaml
- text: "[plugin:vite:css] [sass] expected end of rule. ╷ 342 │ } │ ^ ╵ src\\pages\\spaces\\SpaceDetailPage\\TestGenerationModal.module.scss 342:6 root stylesheet C:/Users/W/Documents/ChatGPT/ТП/studhub-desktop-fix/frontend/src/pages/spaces/SpaceDetailPage/TestGenerationModal.module.scss:342:6 at Object.wrapException (C:\\Users\\W\\Documents\\ChatGPT\\ТП\\studhub-desktop-fix\\frontend\\node_modules\\sass\\sass.dart.js:2317:47) at SpanScanner.error$3$length$position (C:\\Users\\W\\Documents\\ChatGPT\\ТП\\studhub-desktop-fix\\frontend\\node_modules\\sass\\sass.dart.js:88111:15) at SpanScanner.error$1 (C:\\Users\\W\\Documents\\ChatGPT\\ТП\\studhub-desktop-fix\\frontend\\node_modules\\sass\\sass.dart.js:88114:19) at ScssParser0._stylesheet0$_styleRule$2 (C:\\Users\\W\\Documents\\ChatGPT\\ТП\\studhub-desktop-fix\\frontend\\node_modules\\sass\\sass.dart.js:125431:27) at ScssParser0._stylesheet0$_styleRule$0 (C:\\Users\\W\\Documents\\ChatGPT\\ТП\\studhub-desktop-fix\\frontend\\node_modules\\sass\\sass.dart.js:125439:19) at ScssParser0._stylesheet0$_variableDeclarationOrStyleRule$0 (C:\\Users\\W\\Documents\\ChatGPT\\ТП\\studhub-desktop-fix\\frontend\\node_modules\\sass\\sass.dart.js:125247:22) at ScssParser0._stylesheet0$_statement$1$root (C:\\Users\\W\\Documents\\ChatGPT\\ТП\\studhub-desktop-fix\\frontend\\node_modules\\sass\\sass.dart.js:125183:211) at ScssParser0._stylesheet0$_statement$0 (C:\\Users\\W\\Documents\\ChatGPT\\ТП\\studhub-desktop-fix\\frontend\\node_modules\\sass\\sass.dart.js:125186:19) at tear_off.call$0 (C:\\Users\\W\\Documents\\ChatGPT\\ТП\\studhub-desktop-fix\\frontend\\node_modules\\sass\\sass.dart.js:2670:45) at ScssParser0.children$1 (C:\\Users\\W\\Documents\\ChatGPT\\ТП\\studhub-desktop-fix\\frontend\\node_modules\\sass\\sass.dart.js:120595:33) Click outside, press Esc key, or fix the code to dismiss. You can also disable this overlay by setting"
- code: server.hmr.overlay
- text: to
- code: "false"
- text: in
- code: vite.config.ts
- text: .
```

# Test source

```ts
  131 |         headers,
  132 |         json: {
  133 |           spaces: deleted ? spaces.slice(1) : [ownSpace, ...spaces.slice(1)],
  134 |           recent_materials: deleted
  135 |             ? recentMaterials.slice(2)
  136 |             : recentMaterials,
  137 |         },
  138 |       })
  139 |     }
  140 | 
  141 |     if (path === '/api/v1/materials') {
  142 |       const item = recentMaterials.find(
  143 |         (entry) =>
  144 |           entry.is_public && entry.title === url.searchParams.get('search')
  145 |       )
  146 |       expect(item).toBeDefined()
  147 |       return route.fulfill({
  148 |         headers,
  149 |         json: {
  150 |           items: [
  151 |             {
  152 |               ...item,
  153 |               additions_count: [48, 36, 52][recentMaterials.indexOf(item!)],
  154 |             },
  155 |           ],
  156 |           total: 1,
  157 |         },
  158 |       })
  159 |     }
  160 | 
  161 |     if (path === '/spaces/space-0' && request.method() === 'PATCH') {
  162 |       ownSpace = { ...ownSpace, title: request.postDataJSON().title }
  163 |       return route.fulfill({ headers, json: ownSpace })
  164 |     }
  165 |     if (path === '/spaces/space-0' && request.method() === 'DELETE') {
  166 |       expect(hasOriginalFiles).toBe(false)
  167 |       deleted = true
  168 |       return route.fulfill({ status: 204, headers })
  169 |     }
  170 |     if (path === '/subjects') {
  171 |       return route.fulfill({
  172 |         headers,
  173 |         json: spaces.map((space) => ({
  174 |           id: space.subject_id,
  175 |           name: space.subject_name,
  176 |         })),
  177 |       })
  178 |     }
  179 |     if (path === '/spaces') {
  180 |       return route.fulfill({ headers, json: [ownSpace] })
  181 |     }
  182 |     if (path === '/materials') {
  183 |       const source = url.searchParams.get('space_id')
  184 |       return route.fulfill({
  185 |         headers,
  186 |         json: hasOriginalFiles && source === ownSpace.id ? [material] : [],
  187 |       })
  188 |     }
  189 |     if (
  190 |       path === '/spaces/space-0' ||
  191 |       path === '/api/v1/spaces/public/space-1/preview'
  192 |     ) {
  193 |       const space = path === '/spaces/space-0' ? ownSpace : spaces[1]
  194 |       return route.fulfill({
  195 |         headers,
  196 |         json: {
  197 |           ...space,
  198 |           materials: {
  199 |             items: [],
  200 |             total: path === '/spaces/space-0' ? 12 : 0,
  201 |             limit: 10,
  202 |             offset: 0,
  203 |           },
  204 |           tests:
  205 |             path === '/spaces/space-0'
  206 |               ? Array.from({ length: 4 }, (_, index) => ({
  207 |                   id: `test-${index}`,
  208 |                   title: `Тест ${index + 1}`,
  209 |                   questions_count: 7,
  210 |                   difficulty: 'easy',
  211 |                 }))
  212 |               : [],
  213 |           space_summary: null,
  214 |         },
  215 |       })
  216 |     }
  217 |     if (path === '/api/v1/catalog/materials/algorithms/preview') {
  218 |       return route.fulfill({
  219 |         headers,
  220 |         contentType: 'text/plain',
  221 |         body: 'Текст конспекта',
  222 |       })
  223 |     }
  224 |     if (path === '/materials/algorithms/preview') {
  225 |       return route.fulfill({ headers, json: { text: 'Текст конспекта' } })
  226 |     }
  227 |     return route.fulfill({ headers, json: [] })
  228 |   })
  229 | 
  230 |   await page.goto('/')
> 231 |   await expect(page.getByText('Загрузка дашборда…')).toBeVisible()
      |                                                      ^ Error: expect(locator).toBeVisible() failed
  232 |   await expect(page.getByText('У вас пока нет пространств')).toHaveCount(0)
  233 |   release()
  234 | 
  235 |   const table = page.getByRole('table', {
  236 |     name: 'Последние учебные материалы',
  237 |   })
  238 |   await expect(
  239 |     page
  240 |       .getByRole('button', { name: 'Открыть пространство: Математика' })
  241 |       .locator('svg.lucide-percent')
  242 |   ).toBeVisible()
  243 |   await expect(table.getByRole('columnheader')).toHaveCount(9)
  244 |   await expect(table.getByRole('row')).toHaveCount(4)
  245 |   const row = table.getByRole('row').filter({ hasText: material.title })
  246 |   await expect(row.getByText('24 стр.', { exact: true })).toHaveAttribute(
  247 |     'title',
  248 |     '4 КБ'
  249 |   )
  250 |   await expect(row.locator('time')).toHaveAttribute(
  251 |     'datetime',
  252 |     material.created_at
  253 |   )
  254 |   await expect(row.locator('time')).toContainText('01.12.2026')
  255 |   await expect(row.locator('time')).toHaveAttribute(
  256 |     'title',
  257 |     'Добавлен в пространство: 01.12.2026'
  258 |   )
  259 |   await expect(row.getByText('48', { exact: true })).toBeVisible()
  260 |   await expect(
  261 |     table.getByRole('row').nth(2).getByText('36', { exact: true })
  262 |   ).toBeVisible()
  263 |   const algorithms = table.getByRole('row').last()
  264 |   await expect(algorithms.getByText('52', { exact: true })).toBeVisible()
  265 |   const addMaterial = algorithms.getByRole('button', {
  266 |     name: /^Добавить в пространство:/,
  267 |   })
  268 |   await expect(addMaterial).toBeVisible()
  269 |   await expect(page.getByText('34 файла', { exact: true })).toHaveCount(2)
  270 |   expect(requests.toSorted()).toEqual([
  271 |     '/api/v1/dashboard',
  272 |     '/api/v1/materials',
  273 |     '/api/v1/materials',
  274 |     '/api/v1/materials',
  275 |   ])
  276 |   expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
  277 |     1920
  278 |   )
  279 |   await expectBounds(page.getByRole('article').first(), {
  280 |     x: 284,
  281 |     y: 145,
  282 |     width: 309,
  283 |     height: 175,
  284 |   })
  285 |   await expectBounds(table, { x: 284, y: 395, width: 1612, height: 263 })
  286 |   await expect(table.locator('thead .lucide-arrow-down')).toHaveCount(3)
  287 |   // Match the table's column starts to the reference.
  288 |   const columnOffsets = await table.evaluate((element) => {
  289 |     const header = element.querySelector('thead tr')!
  290 |     const body = element.querySelector('tbody tr')!
  291 |     return Array.from(
  292 |       header.children,
  293 |       (cell, index) =>
  294 |         cell.getBoundingClientRect().left -
  295 |         body.children[index].getBoundingClientRect().left
  296 |     )
  297 |   })
  298 |   for (const offset of columnOffsets)
  299 |     expect(Math.abs(offset)).toBeLessThanOrEqual(1)
  300 |   await expectBounds(page.getByRole('searchbox').locator('..'), {
  301 |     x: 284,
  302 |     y: 30,
  303 |     width: 580,
  304 |     height: 48,
  305 |   })
  306 |   await expect(
  307 |     page.getByRole('columnheader', { name: 'Дата загрузки' })
  308 |   ).toHaveAttribute('aria-sort', 'descending')
  309 |   await page.screenshot({ path: testInfo.outputPath('04-dashboard.png') })
  310 |   await page.getByRole('button', { name: 'Действия для Математика' }).click()
  311 |   const renameAction = page.getByRole('button', { name: 'Переименовать' })
  312 |   await expect(renameAction).toBeVisible()
  313 |   await expectBounds(renameAction.locator('..'), {
  314 |     x: 439,
  315 |     y: 311,
  316 |     width: 192,
  317 |     height: 90,
  318 |   })
  319 |   await page.mouse.move(0, 0)
  320 |   await page.screenshot({ path: testInfo.outputPath('04.1-menu.png') })
  321 |   await renameAction.click()
  322 |   const rename = page.getByRole('dialog', {
  323 |     name: 'Переименовать пространство',
  324 |   })
  325 |   await expect(rename).toBeVisible()
  326 |   await expect(rename.getByRole('textbox')).toBeFocused()
  327 |   await expectBounds(rename, { x: 699, y: 339, width: 522, height: 298 })
  328 |   await page.screenshot({ path: testInfo.outputPath('04.3-rename.png') })
  329 |   await rename.getByRole('button', { name: 'Отмена' }).click()
  330 |   hasOriginalFiles = false
  331 |   await page.getByRole('button', { name: 'Действия для Математика' }).click()
```