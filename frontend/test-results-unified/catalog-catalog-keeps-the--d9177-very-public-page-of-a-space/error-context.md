# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: catalog.spec.ts >> catalog keeps the table outline on the header and loads every public page of a space
- Location: tests\catalog.spec.ts:49:1

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: locator('main [data-format="txt"]')
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" locator('main [data-format="txt"]') with timeout 5000ms
  - waiting for locator('main [data-format="txt"]')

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
  39  |   authors: index === 0 ? 'Александр Александрович '.repeat(5) : null,
  40  |   file_type: 'txt',
  41  |   is_public: true,
  42  |   created_at: new Date(Date.parse(date) - index * 86_400_000).toISOString(),
  43  |   added_at: date,
  44  |   file_size_bytes: (62 - index) * 1024,
  45  |   page_count: index + 1,
  46  |   additions_count: index,
  47  | }))
  48  | 
  49  | test('catalog keeps the table outline on the header and loads every public page of a space', async ({
  50  |   page,
  51  | }, testInfo) => {
  52  |   await page.setViewportSize({ width: 1920, height: 1080 })
  53  |   test.setTimeout(60_000)
  54  |   await page.addInitScript((id) => {
  55  |     localStorage.setItem(
  56  |       'studyhub-auth-session',
  57  |       JSON.stringify({
  58  |         access_token: 'catalog-test-token',
  59  |         refresh_token: 'catalog-test-refresh',
  60  |         expires_at: Math.floor(Date.now() / 1000) + 3600,
  61  |         user: { id, email: 'catalog@example.test', user_metadata: {} },
  62  |       })
  63  |     )
  64  |   }, userId)
  65  | 
  66  |   const offsets: number[] = []
  67  |   let hasOwnSpaces = true
  68  |   await page.route(`${backend}/**`, async (route) => {
  69  |     const url = new URL(route.request().url())
  70  |     const headers = {
  71  |       'access-control-allow-origin': '*',
  72  |       'access-control-allow-headers': 'authorization',
  73  |     }
  74  | 
  75  |     if (route.request().method() === 'OPTIONS') {
  76  |       return route.fulfill({ status: 204, headers })
  77  |     }
  78  | 
  79  |     switch (url.pathname) {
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
> 139 |   await expect(homeBadge).toBeVisible()
      |                           ^ Error: expect(locator).toBeVisible() failed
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
  178 |       await expect(sortOption).toBeInViewport({ ratio: 1 })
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
```