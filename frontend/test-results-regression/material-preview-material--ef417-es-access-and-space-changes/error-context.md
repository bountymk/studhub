# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: material-preview.spec.ts >> material preview opens from the catalog, renders pages and handles access and space changes
- Location: tests\material-preview.spec.ts:52:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 1

  Object {
    "height": 922,
    "width": 1319,
-   "x": 300.5,
+   "x": 293,
    "y": 79,
  }
```

# Page snapshot

```yaml
- generic [ref=e1]:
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
        - button "Профиль пользователя preview" [ref=e35] [cursor=pointer]:
          - generic [ref=e36]: PR
      - generic [ref=e37]:
        - heading "Общий каталог" [level=1] [ref=e38]
        - generic [ref=e39]:
          - button "Все" [ref=e41] [cursor=pointer]
          - button "По дате загрузки (сначала новые)" [ref=e43] [cursor=pointer]
        - generic [ref=e49]:
          - generic [ref=e50]:
            - generic [ref=e51]: ФОРМАТ
            - generic [ref=e52]: НАЗВАНИЕ МАТЕРИАЛА
            - generic [ref=e53]: АВТОР
            - generic [ref=e54]: ПРЕДМЕТ / РАЗДЕЛ
            - generic [ref=e55]: ПРОСТРАНСТВО
            - generic [ref=e56]: ДАТА ЗАГРУЗКИ ↓
            - generic [ref=e57]: ОБЪЁМ ↓
            - generic [ref=e58]: ДОБАВЛЕНИЯ ↓
          - generic [ref=e60]:
            - 'button "Предпросмотр материала: Материал для предпросмотра.pdf" [ref=e61] [cursor=pointer]': PDF
            - generic [ref=e62]:
              - button "Материал для предпросмотра.pdf" [ref=e63] [cursor=pointer]
              - generic [ref=e64]: —
            - generic [ref=e65]:
              - generic [ref=e66]: АП
              - generic [ref=e67]: Алексей П.
            - generic [ref=e68]: —
            - button "—" [disabled] [ref=e71] [cursor=pointer]
            - generic [ref=e76]: 01.12.2026
            - generic [ref=e80]: — стр.
            - generic [ref=e81]: "0"
            - button "Добавить материал в пространство" [ref=e89] [cursor=pointer]
  - 'dialog "Предпросмотр материала: Материал для предпросмотра.pdf" [ref=e92]':
    - generic [ref=e93]:
      - banner [ref=e94]:
        - generic [ref=e95]: PDF
        - generic [ref=e96]:
          - strong [ref=e97]: Материал для предпросмотра.pdf
          - generic "Алексей П." [ref=e98]
        - generic [ref=e99]:
          - button "Скачать" [disabled] [ref=e100]
          - button "Добавить в пространство" [disabled] [ref=e104]
        - button "Закрыть предпросмотр материала" [active] [ref=e106] [cursor=pointer]
      - status [ref=e111]: Загрузка материала…
```

# Test source

```ts
  82  |     const headers = {
  83  |       'access-control-allow-origin': '*',
  84  |       'access-control-allow-headers': 'authorization, content-type, range',
  85  |       'access-control-allow-methods': 'GET, POST, OPTIONS',
  86  |     }
  87  |     if (request.method() === 'OPTIONS')
  88  |       return route.fulfill({ status: 204, headers })
  89  |     switch (url.pathname) {
  90  |       case '/api/v1/materials':
  91  |         return route.fulfill({ headers, json: { items: [current], total: 1 } })
  92  |       case '/spaces':
  93  |         return route.fulfill({ headers, json: [ownSpace, destination] })
  94  |       case '/spaces/public':
  95  |         return route.fulfill({ headers, json: [publicSpace] })
  96  |       case '/materials':
  97  |         return route.fulfill({
  98  |           headers,
  99  |           json:
  100 |             linked || url.searchParams.get('space_id') === ownSpace.id
  101 |               ? [material]
  102 |               : [],
  103 |         })
  104 |       case '/spaces/target/materials/preview-fixture':
  105 |         expect(request.postData()).toBe(null)
  106 |         linked = true
  107 |         return route.fulfill({ status: 201, headers, json: {} })
  108 |       case '/api/v1/catalog/materials/preview-fixture/preview-structure': {
  109 |         expect(await request.headerValue('authorization')).toBe(
  110 |           'Bearer preview-test-token'
  111 |         )
  112 |         if (current.file_type === 'pdf' && pdfStructureRequests++ === 0)
  113 |           return route.fulfill({ headers, json: { status: 'pending' } })
  114 |         const section = {
  115 |           pdf: { title: 'Вторая глава PDF', page: 2, level: 1 },
  116 |           docx: {
  117 |             title: 'Основные понятия',
  118 |             page: 1,
  119 |             level: 2,
  120 |             offset: docxContent.indexOf('1. Основные'),
  121 |           },
  122 |           txt: {
  123 |             title: 'Примеры',
  124 |             page: 2,
  125 |             level: 2,
  126 |             offset: txtContent.indexOf('##'),
  127 |           },
  128 |         }[current.file_type as 'pdf' | 'docx' | 'txt']
  129 |         return route.fulfill({
  130 |           headers,
  131 |           json: {
  132 |             status: 'ready',
  133 |             page_count: current.file_type === 'docx' ? 1 : 2,
  134 |             page_starts:
  135 |               current.file_type === 'txt'
  136 |                 ? [0, txtContent.indexOf('##')]
  137 |                 : undefined,
  138 |             sections: [section],
  139 |           },
  140 |         })
  141 |       }
  142 |       case '/api/v1/catalog/materials/preview-fixture/preview':
  143 |         expect(await request.headerValue('authorization')).toBe(
  144 |           'Bearer preview-test-token'
  145 |         )
  146 |         if (available !== 200)
  147 |           return route.fulfill({ status: available, headers, json: {} })
  148 |         if (current.file_type === 'docx') {
  149 |           expect(request.headers().range).toBe('bytes=0-0')
  150 |           return route.fulfill({ status: 206, headers, body: 'P' })
  151 |         }
  152 |         return route.fulfill(
  153 |           current.file_type === 'pdf'
  154 |             ? { headers, contentType: 'application/pdf', body: binary }
  155 |             : {
  156 |                 headers,
  157 |                 contentType: 'text/plain',
  158 |                 body: txtContent,
  159 |               }
  160 |         )
  161 |       case '/materials/preview-fixture/preview':
  162 |         return route.fulfill({ headers, json: { text: docxContent } })
  163 |       case '/materials/preview-fixture/file':
  164 |         return route.fulfill({
  165 |           headers,
  166 |           contentType: 'application/pdf',
  167 |           body: binary,
  168 |         })
  169 |       default:
  170 |         return route.fulfill({ headers, json: [] })
  171 |     }
  172 |   })
  173 | 
  174 |   await page.setViewportSize({ width: 1920, height: 1080 })
  175 |   await page.goto('/catalog')
  176 |   const icon = page.getByRole('button', {
  177 |     name: `Предпросмотр материала: ${material.title}`,
  178 |   })
  179 |   const dialog = page.getByRole('dialog')
  180 |   await icon.click()
  181 |   await expect(dialog).toBeVisible()
> 182 |   expect(await dialog.boundingBox()).toEqual({
      |                                      ^ Error: expect(received).toEqual(expected) // deep equality
  183 |     x: 300.5,
  184 |     y: 79,
  185 |     width: 1319,
  186 |     height: 922,
  187 |   })
  188 |   await expect(dialog.getByText('PDF', { exact: true })).toHaveCSS(
  189 |     'color',
  190 |     'rgb(239, 68, 68)'
  191 |   )
  192 |   const pageNumber = dialog.getByRole('textbox', { name: 'Номер страницы' })
  193 |   const canvas = dialog.locator('canvas')
  194 |   const renderedPixel = () =>
  195 |     canvas.evaluate((element: HTMLCanvasElement) =>
  196 |       element.getContext('2d')?.getImageData(10, 10, 1, 1).data.join(',')
  197 |     )
  198 | 
  199 |   await expect(pageNumber).toHaveValue('1')
  200 |   await expect(dialog.getByText('из 2')).toBeVisible()
  201 |   await expect(
  202 |     dialog.getByRole('button', { name: 'Предыдущая страница' })
  203 |   ).toBeDisabled()
  204 |   await expect.poll(renderedPixel).toBe('0,0,0,255')
  205 |   await expect(dialog.getByText('Готовим оглавление…')).toBeVisible()
  206 |   const outline = dialog.getByRole('combobox', { name: 'Перейти к разделу' })
  207 |   await outline.selectOption({ label: 'Вторая глава PDF · стр. 2' })
  208 |   await expect(pageNumber).toHaveValue('2')
  209 |   await expect.poll(renderedPixel).toBe('255,255,255,255')
  210 |   await page.screenshot({ path: testInfo.outputPath('preview-pdf.png') })
  211 |   await pageNumber.fill('1')
  212 |   await pageNumber.press('Enter')
  213 |   await expect(pageNumber).toHaveValue('1')
  214 |   await expect.poll(renderedPixel).toBe('0,0,0,255')
  215 |   const width = await canvas.evaluate(
  216 |     (element) => element.getBoundingClientRect().width
  217 |   )
  218 |   await dialog.getByRole('button', { name: 'Увеличить масштаб' }).click()
  219 |   await expect(dialog.getByRole('combobox', { name: 'Масштаб' })).toHaveValue(
  220 |     '125'
  221 |   )
  222 |   await expect
  223 |     .poll(async () =>
  224 |       canvas.evaluate((element) => element.getBoundingClientRect().width)
  225 |     )
  226 |     .toBeGreaterThan(width)
  227 | 
  228 |   const add = dialog.getByRole('button', { name: 'Добавить в пространство' })
  229 |   const menu = dialog.getByRole('group', { name: 'Личные пространства' })
  230 |   await expect(menu).toBeHidden()
  231 |   await add.click()
  232 |   await expect(menu).toBeVisible()
  233 |   const buttonBox = await add.boundingBox()
  234 |   expect(await menu.boundingBox()).toMatchObject({
  235 |     width: 277,
  236 |     y: (buttonBox?.y ?? 0) + (buttonBox?.height ?? 0) + 6,
  237 |   })
  238 |   await expect(
  239 |     menu.getByRole('button', { name: /^Физика/ }).getByLabel('Добавлено')
  240 |   ).toBeVisible()
  241 |   await expect(menu.getByText(publicSpace.title)).toHaveCount(0)
  242 |   await page.screenshot({ path: testInfo.outputPath('preview-spaces.png') })
  243 |   const space = menu.getByRole('button', { name: /^Математика/ })
  244 |   await expect(space).not.toHaveAttribute('aria-disabled', 'true')
  245 |   await space.click()
  246 |   await expect(space.getByLabel('Добавлено')).toBeVisible()
  247 |   await expect(
  248 |     page.getByText('Материал успешно добавлен в пространство «Математика»', {
  249 |       exact: true,
  250 |     })
  251 |   ).toBeVisible()
  252 |   await page.keyboard.press('Escape')
  253 |   await expect(add).toHaveAttribute('aria-expanded', 'false')
  254 |   await expect(dialog).toBeVisible()
  255 | 
  256 |   const download = page.waitForEvent('download')
  257 |   await dialog.getByRole('button', { name: 'Скачать' }).click()
  258 |   expect((await download).suggestedFilename()).toBe(material.title)
  259 |   await page.keyboard.press('Escape')
  260 |   await expect(dialog).toHaveCount(0)
  261 |   await expect(icon).toBeFocused()
  262 | 
  263 |   for (const status of [403, 404]) {
  264 |     available = status
  265 |     await page
  266 |       .getByRole('button', { name: material.title, exact: true })
  267 |       .click()
  268 |     await expect(dialog.getByRole('alert')).toHaveText(
  269 |       `Нет доступа к материалу (${status})`
  270 |     )
  271 |     await expect(
  272 |       page
  273 |         .locator('[data-tone="error"]')
  274 |         .getByText(`Нет доступа к материалу (${status})`, { exact: true })
  275 |     ).toBeVisible()
  276 |     await expect(dialog.getByRole('button', { name: 'Скачать' })).toHaveCount(0)
  277 |     if (status === 403)
  278 |       await page.screenshot({
  279 |         path: testInfo.outputPath('preview-forbidden.png'),
  280 |       })
  281 |     await dialog.getByRole('button', { name: 'Закрыть', exact: true }).click()
  282 |   }
```