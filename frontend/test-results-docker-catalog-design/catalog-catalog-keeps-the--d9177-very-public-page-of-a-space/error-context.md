# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: catalog.spec.ts >> catalog keeps the table outline on the header and loads every public page of a space
- Location: docker-smoke\catalog.spec.ts:49:1

# Error details

```
Error: expect(locator).toBeInViewport() failed

Locator:  getByRole('button', { name: 'По популярности', exact: true })
Expected: in viewport
Received: viewport ratio 0
Timeout:  5000ms

Call log:
  - Expect "toBeInViewport" getByRole('button', { name: 'По популярности', exact: true }) with timeout 5000ms
  - waiting for getByRole('button', { name: 'По популярности', exact: true })
    14 × locator resolved to <button type="button" aria-pressed="false" class="_sortOption_1ixsa_197 ">…</button>
       - unexpected value "viewport ratio 0"

```

```yaml
- button "По популярности"
```

# Test source

```ts
  78  | 
  79  |     switch (url.pathname.replace(/^\/backend/, '')) {
  80  |       case '/api/v1/dashboard':
  81  |         return route.fulfill({
  82  |           headers,
  83  |           json: {
  84  |             spaces: [],
  85  |             recent_materials: [{ ...materials[0], is_public: false }],
  86  |           },
  87  |         })
  88  |       case '/spaces':
  89  |         return route.fulfill({
  90  |           headers,
  91  |           json: hasOwnSpaces ? ownSpaces : [],
  92  |         })
  93  |       case '/spaces/public':
  94  |         return route.fulfill({ headers, json: [space] })
  95  |       case '/materials':
  96  |         return route.fulfill({ headers, json: [] })
  97  |       case `/spaces/${destination.id}/materials/file-1`:
  98  |         expect(route.request().method()).toBe('POST')
  99  |         return route.fulfill({ status: 201, headers, json: {} })
  100 |       case '/subjects':
  101 |         return route.fulfill({ headers, json: subjects })
  102 |       case '/api/v1/materials': {
  103 |         const spaceId = url.searchParams.get('space_id')
  104 |         expect([space.id, null]).toContain(spaceId)
  105 |         const offset = Number(url.searchParams.get('offset'))
  106 |         const limit = Number(url.searchParams.get('limit'))
  107 |         const sort = url.searchParams.get('sort')
  108 |         const reverse =
  109 |           sort === 'date_asc' || sort === 'size_asc' || sort === 'popular'
  110 |         const catalog = spaceId ? materials : materials.slice(0, 6)
  111 |         const ordered = url.searchParams.has('search')
  112 |           ? []
  113 |           : reverse
  114 |             ? [...catalog].reverse()
  115 |             : catalog
  116 |         offsets.push(offset)
  117 |         return route.fulfill({
  118 |           headers,
  119 |           json: {
  120 |             items: ordered.slice(offset, offset + limit),
  121 |             total: ordered.length,
  122 |             offset,
  123 |             limit,
  124 |           },
  125 |         })
  126 |       }
  127 |       default:
  128 |         return route.fulfill({ headers, json: [] })
  129 |     }
  130 |   })
  131 | 
  132 |   const logo = page.getByRole('button', { name: 'STUDHUB — главная' })
  133 |   const badgeColor = (element: Element) => {
  134 |     const { color, backgroundColor } = getComputedStyle(element)
  135 |     return { color, backgroundColor }
  136 |   }
  137 |   await page.goto('/')
  138 |   const homeBadge = page.locator('main [data-format="txt"]')
  139 |   await expect(homeBadge).toBeVisible()
  140 |   const color = await homeBadge.evaluate(badgeColor)
  141 |   const homeLogoBounds = await logo.boundingBox()
  142 | 
  143 |   await page.goto(`/catalog?space_id=${space.id}`)
  144 |   await expect(
  145 |     page.getByRole('heading', { name: /Публичные материалы пространства/ })
  146 |   ).toBeVisible()
  147 |   const badges = page.locator('main [data-format="txt"]')
  148 |   await expect(badges.first()).toBeVisible()
  149 |   expect(await badges.first().evaluate(badgeColor)).toEqual(color)
  150 |   expect(await logo.boundingBox()).toEqual(homeLogoBounds)
  151 | 
  152 |   const header = page.getByText('ФОРМАТ', { exact: true }).locator('..')
  153 |   await expect(header).toHaveCSS('border-top-width', '1px')
  154 |   await expect(header).toHaveCSS('border-radius', '9px')
  155 |   await expect(header.locator('..')).toHaveCSS('border-top-width', '0px')
  156 |   await page.screenshot({ path: testInfo.outputPath('catalog-1920x1080.png') })
  157 | 
  158 |   const firstRow = badges.first().locator('..')
  159 |   const sortToggle = page.locator('button[aria-expanded]').filter({
  160 |     hasText: 'Сортировка:',
  161 |   })
  162 |   await sortToggle.click()
  163 |   const sortOption = page.getByRole('button', {
  164 |     name: 'По популярности',
  165 |     exact: true,
  166 |   })
  167 |   for (const [width, height, visibleColumns] of [
  168 |     [1440, 900, 9],
  169 |     [1280, 800, 9],
  170 |     [1180, 800, 9],
  171 |     [1100, 800, 7],
  172 |     [768, 800, 3],
  173 |     [390, 844, 3],
  174 |     [1920, 1080, 9],
  175 |   ]) {
  176 |     await test.step(`resize to ${width}×${height}`, async () => {
  177 |       await page.setViewportSize({ width, height })
> 178 |       await expect(sortOption).toBeInViewport({ ratio: 1 })
      |                                ^ Error: expect(locator).toBeInViewport() failed
  179 | 
  180 |       const columns = (element: Element) =>
  181 |         Array.from(element.children, (child, index) => {
  182 |           const { left, right, width } = child.getBoundingClientRect()
  183 |           return { index, left, right, width }
  184 |         }).filter((column) => column.width > 0)
  185 | 
  186 |       const headings = await header.evaluate(columns)
  187 |       const cells = await firstRow.evaluate(columns)
  188 |       expect(headings).toHaveLength(visibleColumns)
  189 |       expect(cells.map((cell) => cell.index)).toEqual(
  190 |         headings.map((heading) => heading.index)
  191 |       )
  192 |       for (const [index, cell] of cells.entries()) {
  193 |         expect(Math.abs(cell.left - headings[index].left)).toBeLessThanOrEqual(
  194 |           1
  195 |         )
  196 |         if (cell.index !== 0) {
  197 |           expect(
  198 |             Math.abs(cell.right - headings[index].right)
  199 |           ).toBeLessThanOrEqual(1)
  200 |         }
  201 |       }
  202 | 
  203 |       const wrapped = await header.evaluate((element) => {
  204 |         const labels = element.querySelectorAll('span:first-child, button')
  205 |         return Array.from(labels)
  206 |           .filter((label) => {
  207 |             if (!label.getClientRects().length || !label.firstChild)
  208 |               return false
  209 |             const text = document.createRange()
  210 |             text.selectNodeContents(label.firstChild)
  211 |             const arrow = label.querySelector('svg')
  212 |             return (
  213 |               text.getClientRects().length > 1 ||
  214 |               (arrow !== null &&
  215 |                 arrow.getBoundingClientRect().left <
  216 |                   text.getBoundingClientRect().right)
  217 |             )
  218 |           })
  219 |           .map((label) => label.textContent)
  220 |       })
  221 |       expect(wrapped).toEqual([])
  222 | 
  223 |       await expect
  224 |         .poll(() =>
  225 |           page.evaluate(() => {
  226 |             const root = document.documentElement
  227 |             return root.scrollWidth - root.clientWidth
  228 |           })
  229 |         )
  230 |         .toBeLessThanOrEqual(1)
  231 |       await expect(
  232 |         firstRow.getByRole('button', {
  233 |           name: 'Добавить материал в пространство',
  234 |         })
  235 |       ).toBeInViewport({ ratio: 1 })
  236 |     })
  237 |   }
  238 |   await sortToggle.click()
  239 | 
  240 |   await expect(async () => {
  241 |     await badges.last().scrollIntoViewIfNeeded()
  242 |     await expect(badges).toHaveCount(62, { timeout: 500 })
  243 |   }).toPass({ timeout: 10000 })
  244 |   await expect(
  245 |     page.getByRole('button', { name: 'Лекция 62', exact: true })
  246 |   ).toBeVisible()
  247 |   expect(offsets).toEqual([0, 30, 60])
  248 | 
  249 |   for (const [column, sort, firstTitle] of [
  250 |     [/^Дата загрузки$/i, 'date_asc', 'Лекция 62'],
  251 |     [/^Дата загрузки$/i, 'date_desc', 'Лекция 1'],
  252 |     [/^Объём$/i, 'size', 'Лекция 1'],
  253 |     [/^Объём$/i, 'size_asc', 'Лекция 62'],
  254 |     [/^Добавления$/i, 'popular', 'Лекция 62'],
  255 |     [/^Добавления$/i, 'popular_asc', 'Лекция 1'],
  256 |   ] as const) {
  257 |     const request = page.waitForRequest((req) => {
  258 |       const url = new URL(req.url())
  259 |       return (
  260 |         url.pathname.endsWith('/api/v1/materials') &&
  261 |         url.searchParams.get('sort') === sort &&
  262 |         url.searchParams.get('offset') === '0'
  263 |       )
  264 |     })
  265 |     const button = header.getByRole('button', { name: column })
  266 |     await button.click()
  267 |     await request
  268 |     await expect(button).toHaveAttribute('aria-pressed', 'true')
  269 |     await expect(
  270 |       firstRow.getByRole('button', { name: firstTitle, exact: true })
  271 |     ).toBeVisible()
  272 |   }
  273 | 
  274 |   await page.goto('/catalog')
  275 |   await expect(
  276 |     page.getByRole('heading', { name: 'Общий каталог' })
  277 |   ).toBeVisible()
  278 |   await expect(badges.first()).toBeVisible()
```