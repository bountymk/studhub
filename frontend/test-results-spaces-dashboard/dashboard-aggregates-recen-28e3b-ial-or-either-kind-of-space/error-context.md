# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: dashboard.spec.ts >> aggregates recent data and opens a material or either kind of space
- Location: docker-smoke\dashboard.spec.ts:106:1

# Error details

```
Error: page.goto: net::ERR_CONNECTION_TIMED_OUT at http://127.0.0.1:5173/
Call log:
  - navigating to "http://127.0.0.1:5173/", waiting until "load"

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
  130 |       return route.fulfill({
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
> 230 |   await page.goto('/')
      |              ^ Error: page.goto: net::ERR_CONNECTION_TIMED_OUT at http://127.0.0.1:5173/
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
  291 |     const start = (cell: Element) => {
  292 |       if (cell.firstElementChild)
  293 |         return cell.firstElementChild.getBoundingClientRect().left
  294 |       const range = document.createRange()
  295 |       range.selectNodeContents(cell)
  296 |       return range.getBoundingClientRect().left
  297 |     }
  298 |     return Array.from(
  299 |       header.children,
  300 |       (cell, index) => start(cell) - start(body.children[index])
  301 |     )
  302 |   })
  303 |   const expectedOffsets = [1, 0, 0, 0, 0, 0, 0, 0]
  304 |   for (const [index, offset] of columnOffsets.entries()) {
  305 |     expect(Math.abs(offset - expectedOffsets[index])).toBeLessThanOrEqual(1)
  306 |   }
  307 |   await expectBounds(page.getByRole('searchbox').locator('..'), {
  308 |     x: 284,
  309 |     y: 30,
  310 |     width: 580,
  311 |     height: 48,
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
```