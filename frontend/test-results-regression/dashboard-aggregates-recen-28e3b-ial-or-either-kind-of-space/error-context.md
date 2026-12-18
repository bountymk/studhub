# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: dashboard.spec.ts >> aggregates recent data and opens a material or either kind of space
- Location: tests\dashboard.spec.ts:106:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 1920
Received: 1905
```

# Page snapshot

```yaml
- generic [ref=e3]:
  - complementary [ref=e4]:
    - button "STUDHUB — главная" [ref=e5] [cursor=pointer]: STUDHUB
    - navigation "Основная навигация" [ref=e6]:
      - button "Главная" [ref=e7] [cursor=pointer]
      - button "Каталог" [ref=e9] [cursor=pointer]
      - button "Пространства" [ref=e16] [cursor=pointer]
    - button "Загрузить материал" [ref=e21] [cursor=pointer]
  - main [ref=e24]:
    - generic [ref=e25]:
      - searchbox "Поиск по документам и предметам" [ref=e30]
      - button "Профиль пользователя Иван Иванов" [ref=e32] [cursor=pointer]:
        - generic [ref=e33]: Привет, Иван 👋
        - generic [ref=e34]: ИИ
    - generic [ref=e35]:
      - region "Ваши предметные пространства" [ref=e36]:
        - heading "Ваши предметные пространства" [level=1] [ref=e37]
        - generic [ref=e38]:
          - article [ref=e39]:
            - 'button "Открыть пространство: Математика" [ref=e40] [cursor=pointer]':
              - generic "Математика" [ref=e47]
            - generic [ref=e48]:
              - generic [ref=e49]: 34 файла
              - button "Действия для Математика" [ref=e52] [cursor=pointer]
          - article [ref=e57]:
            - 'button "Открыть пространство: Компьютерные науки" [ref=e58] [cursor=pointer]':
              - generic "Компьютерные науки" [ref=e62]
            - generic [ref=e63]:
              - generic [ref=e64]: 34 файла
              - button "Действия для Компьютерные науки" [ref=e67] [cursor=pointer]
          - article [ref=e72]:
            - 'button "Открыть пространство: Биология" [ref=e73] [cursor=pointer]':
              - generic "Биология" [ref=e88]
            - generic [ref=e89]:
              - generic [ref=e90]: 46 файлов
              - button "Действия для Биология" [ref=e93] [cursor=pointer]
          - article [ref=e98]:
            - 'button "Открыть пространство: Физика" [ref=e99] [cursor=pointer]':
              - generic "Физика" [ref=e106]
            - generic [ref=e107]:
              - generic [ref=e108]: 33 файла
              - button "Действия для Физика" [ref=e111] [cursor=pointer]
          - article [ref=e116]:
            - 'button "Открыть пространство: Английский язык" [ref=e117] [cursor=pointer]':
              - generic [ref=e119]: A B
              - generic "Английский язык" [ref=e121]
            - generic [ref=e122]:
              - generic [ref=e123]: 28 файлов
              - button "Действия для Английский язык" [ref=e126] [cursor=pointer]
      - region "Последние учебные материалы" [ref=e131]:
        - heading "Последние учебные материалы" [level=2] [ref=e132]
        - table "Последние учебные материалы" [ref=e134]:
          - rowgroup [ref=e135]:
            - row [ref=e136]:
              - columnheader "Формат" [ref=e137]
              - columnheader "Название материала" [ref=e138]
              - columnheader "Автор" [ref=e139]
              - columnheader "Предмет / раздел" [ref=e140]
              - columnheader "Пространство" [ref=e141]
              - columnheader "Дата загрузки" [ref=e142]:
                - button "Дата загрузки" [ref=e143] [cursor=pointer]
              - columnheader "Объём" [ref=e146]:
                - button "Объём" [ref=e147] [cursor=pointer]
              - columnheader "Добавления" [ref=e151]:
                - button "Добавления" [ref=e152] [cursor=pointer]
          - rowgroup [ref=e156]:
            - row [ref=e157] [cursor=pointer]:
              - cell "PDF" [ref=e158]
              - cell "Дифференциальные уравнения (лекция 4) Линейные неоднородные ДУ 2-го порядка" [ref=e160]:
                - button "Дифференциальные уравнения (лекция 4)" [ref=e161]
                - generic "Линейные неоднородные ДУ 2-го порядка" [ref=e162]
              - cell "Алексей П." [ref=e163]:
                - generic [ref=e164]:
                  - generic [aria-hidden] [ref=e165]: Ал
                  - generic "Алексей П." [ref=e166]
              - cell "Математика" [ref=e167]
              - cell "Математика" [ref=e169]:
                - generic "Математика" [ref=e170]:
                  - generic [aria-hidden] [ref=e171]: "%"
              - cell [ref=e173]:
                - time [ref=e174]: Сегодня, 14:20
              - cell "24 стр." [ref=e177]
              - cell [ref=e178]:
                - generic [ref=e179]:
                  - generic [ref=e180]: "48"
                  - button "Поделиться Дифференциальные уравнения (лекция 4)" [ref=e184]
            - row [ref=e191] [cursor=pointer]:
              - cell "PDF" [ref=e192]
              - cell "Дифференциальные уравнения (лекция 3) Однородные уравнения с постоянными коэффициентами" [ref=e194]:
                - button "Дифференциальные уравнения (лекция 3)" [ref=e195]
                - generic "Однородные уравнения с постоянными коэффициентами" [ref=e196]
              - cell "Алексей П." [ref=e197]:
                - generic [ref=e198]:
                  - generic [aria-hidden] [ref=e199]: Ал
                  - generic "Алексей П." [ref=e200]
              - cell "Математика" [ref=e201]
              - cell "Математика" [ref=e203]:
                - generic "Математика" [ref=e204]:
                  - generic [aria-hidden] [ref=e205]: "%"
              - cell [ref=e207]:
                - time [ref=e208]: Вчера, 18:05
              - cell "18 стр." [ref=e211]
              - cell [ref=e212]:
                - generic [ref=e213]:
                  - generic [ref=e214]: "36"
                  - button "Поделиться Дифференциальные уравнения (лекция 3)" [ref=e218]
            - row [ref=e225] [cursor=pointer]:
              - cell "DOCX" [ref=e226]
              - cell "Алгоритмы и структуры данных (семестр 3) Красно-черные деревья и B-деревья поиска" [ref=e228]:
                - button "Алгоритмы и структуры данных (семестр 3)" [ref=e229]
                - generic "Красно-черные деревья и B-деревья поиска" [ref=e230]
              - cell "Михаил С." [ref=e231]:
                - generic [ref=e232]:
                  - generic [aria-hidden] [ref=e233]: Ми
                  - generic "Михаил С." [ref=e234]
              - cell "Компьютерные науки" [ref=e235]
              - cell "Компьютерные науки" [ref=e237]:
                - generic "Компьютерные науки" [ref=e238]:
                  - generic [aria-hidden] [ref=e239]: "%"
              - cell [ref=e241]:
                - time [ref=e242]: 08 нояб 2026
              - cell "16 стр." [ref=e245]
              - cell [ref=e246]:
                - generic [ref=e247]:
                  - generic [ref=e248]: "52"
                  - button "Поделиться Алгоритмы и структуры данных (семестр 3)" [ref=e252]
```

# Test source

```ts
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
  231 |   await expect(page.getByText('Загрузка дашборда…')).toBeVisible()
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
  243 |   await expect(table.getByRole('columnheader')).toHaveCount(8)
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
  254 |   await expect(row.locator('time')).toContainText('Сегодня')
  255 |   await expect(row.locator('time')).toHaveAttribute(
  256 |     'title',
  257 |     'Добавлен в пространство: Сегодня, 15:00'
  258 |   )
  259 |   await expect(row.getByText('48', { exact: true })).toBeVisible()
  260 |   await expect(
  261 |     table.getByRole('row').nth(2).getByText('36', { exact: true })
  262 |   ).toBeVisible()
  263 |   const algorithms = table.getByRole('row').last()
  264 |   await expect(algorithms.getByText('52', { exact: true })).toBeVisible()
  265 |   await expect(row.getByRole('button', { name: /^Поделиться/ })).toHaveCSS(
  266 |     'opacity',
  267 |     '0'
  268 |   )
  269 |   await expect(page.getByText('34 файла', { exact: true })).toHaveCount(2)
  270 |   expect(requests.toSorted()).toEqual([
  271 |     '/api/v1/dashboard',
  272 |     '/api/v1/materials',
  273 |     '/api/v1/materials',
  274 |     '/api/v1/materials',
  275 |   ])
> 276 |   expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
      |                                                                           ^ Error: expect(received).toBe(expected) // Object.is equality
  277 |     1920
  278 |   )
  279 |   await expectBounds(page.getByRole('article').first(), {
  280 |     x: 290,
  281 |     y: 145,
  282 |     width: 298,
  283 |     height: 175,
  284 |   })
  285 |   await expectBounds(table, { x: 290, y: 399, width: 1554, height: 244 })
  286 |   // Keep approved offsets in the other columns; author has a shared text center.
  287 |   const columnOffsets = await table.evaluate((element) => {
  288 |     const header = element.querySelector('thead tr')!
  289 |     const body = element.querySelector('tbody tr')!
  290 |     const start = (cell: Element) => {
  291 |       if (cell.firstElementChild)
  292 |         return cell.firstElementChild.getBoundingClientRect().left
  293 |       const range = document.createRange()
  294 |       range.selectNodeContents(cell)
  295 |       return range.getBoundingClientRect().left
  296 |     }
  297 |     return Array.from(
  298 |       header.children,
  299 |       (cell, index) => start(cell) - start(body.children[index])
  300 |     )
  301 |   })
  302 |   const expectedOffsets = [0, 0, 0, 16, 29, 0, 0, 0]
  303 |   for (const [index, offset] of columnOffsets.entries()) {
  304 |     if (index === 2) continue
  305 |     expect(Math.abs(offset - expectedOffsets[index])).toBeLessThanOrEqual(1)
  306 |   }
  307 |   await expectBounds(page.getByRole('searchbox').locator('..'), {
  308 |     x: 290,
  309 |     y: 33,
  310 |     width: 520,
  311 |     height: 44,
  312 |   })
  313 |   await expect(
  314 |     page.getByRole('columnheader', { name: 'Дата загрузки' })
  315 |   ).toHaveAttribute('aria-sort', 'descending')
  316 |   await page.screenshot({ path: testInfo.outputPath('04-dashboard.png') })
  317 |   await page.getByRole('button', { name: 'Действия для Математика' }).click()
  318 |   const renameAction = page.getByRole('button', { name: 'Переименовать' })
  319 |   await expect(renameAction).toBeVisible()
  320 |   await expectBounds(renameAction.locator('..'), {
  321 |     x: 439,
  322 |     y: 311,
  323 |     width: 192,
  324 |     height: 90,
  325 |   })
  326 |   await page.mouse.move(0, 0)
  327 |   await page.screenshot({ path: testInfo.outputPath('04.1-menu.png') })
  328 |   await renameAction.click()
  329 |   const rename = page.getByRole('dialog', {
  330 |     name: 'Переименовать пространство',
  331 |   })
  332 |   await expect(rename).toBeVisible()
  333 |   await expect(rename.getByRole('textbox')).toBeFocused()
  334 |   await expectBounds(rename, { x: 699, y: 339, width: 522, height: 298 })
  335 |   await page.screenshot({ path: testInfo.outputPath('04.3-rename.png') })
  336 |   await rename.getByRole('button', { name: 'Отмена' }).click()
  337 |   hasOriginalFiles = false
  338 |   await page.getByRole('button', { name: 'Действия для Математика' }).click()
  339 |   await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  340 |   const confirmation = page.getByRole('dialog', {
  341 |     name: 'Удалить пространство?',
  342 |   })
  343 |   await expect(confirmation.locator('svg.lucide-percent')).toBeVisible()
  344 |   await expect(confirmation).toContainText('12 материалов • 4 теста')
  345 |   await expectBounds(confirmation, { x: 675, y: 309, width: 570, height: 400 })
  346 |   await page.mouse.move(0, 0)
  347 |   await page.screenshot({ path: testInfo.outputPath('04.4-delete.png') })
  348 |   await confirmation.getByRole('button', { name: 'Отмена' }).click()
  349 |   hasOriginalFiles = true
  350 |   const sortByAdditions = table.getByRole('button', { name: 'Добавления' })
  351 |   await sortByAdditions.click()
  352 |   await expect(table.getByRole('row').nth(1)).toContainText(
  353 |     'Алгоритмы и структуры данных'
  354 |   )
  355 |   await sortByAdditions.click()
  356 |   await expect(table.getByRole('row').nth(1)).toContainText(
  357 |     'Дифференциальные уравнения (лекция 3)'
  358 |   )
  359 |   await table.getByRole('button', { name: 'Дата загрузки' }).click()
  360 |   await row.hover()
  361 |   await expect(row.getByRole('button', { name: /^Поделиться/ })).toHaveCSS(
  362 |     'opacity',
  363 |     '1'
  364 |   )
  365 | 
  366 |   const search = page.getByRole('searchbox')
  367 |   await search.fill('несуществующий материал')
  368 |   await expect(
  369 |     page.getByText('По вашему запросу ничего не найдено')
  370 |   ).toHaveCount(2)
  371 |   await search.clear()
  372 | 
  373 |   await algorithms.getByText('Михаил С.').click()
  374 |   await expect(page.getByRole('dialog')).toContainText('Текст конспекта')
  375 |   await page.keyboard.press('Escape')
  376 |   const previewButton = algorithms.getByRole('button', {
```