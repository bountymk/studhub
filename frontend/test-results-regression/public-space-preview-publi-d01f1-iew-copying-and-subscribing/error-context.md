# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: public-space-preview.spec.ts >> public space preview paginates API materials and supports file preview, copying and subscribing
- Location: tests\public-space-preview.spec.ts:49:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 1

  Object {
    "height": 780,
    "width": 960,
-   "x": 480,
+   "x": 472.5,
    "y": 150,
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
        - heading "Публичные материалы пространства «Высшая математика»" [level=1] [ref=e38]
        - generic [ref=e39]:
          - generic [ref=e40]:
            - button "Все" [ref=e41] [cursor=pointer]
            - button "Математика" [ref=e42] [cursor=pointer]
          - button "По дате загрузки (сначала новые)" [ref=e44] [cursor=pointer]
        - generic [ref=e50]:
          - generic [ref=e51]:
            - generic [ref=e52]: ФОРМАТ
            - generic [ref=e53]: НАЗВАНИЕ МАТЕРИАЛА
            - generic [ref=e54]: АВТОР
            - generic [ref=e55]: ПРЕДМЕТ / РАЗДЕЛ
            - generic [ref=e56]: ПРОСТРАНСТВО
            - generic [ref=e57]: ДАТА ЗАГРУЗКИ ↓
            - generic [ref=e58]: ОБЪЁМ ↓
            - generic [ref=e59]: ДОБАВЛЕНИЯ ↓
          - generic [ref=e60]:
            - generic [ref=e61]:
              - 'button "Предпросмотр материала: Лекция 1.pdf" [ref=e62] [cursor=pointer]': PDF
              - generic [ref=e63]:
                - button "Лекция 1.pdf" [ref=e64] [cursor=pointer]
                - generic [ref=e65]: —
              - generic [ref=e66]:
                - generic [ref=e67]: —
                - generic [ref=e68]: —
              - generic [ref=e69]: Математика
              - button "Высшая математика" [ref=e72] [cursor=pointer]
              - generic [ref=e78]: 01.12.2026
              - generic [ref=e82]: — стр.
              - generic [ref=e83]: "0"
              - button "Добавить материал в пространство" [ref=e91] [cursor=pointer]
            - generic [ref=e93]:
              - 'button "Предпросмотр материала: Лекция 2.docx" [ref=e94] [cursor=pointer]': DOCX
              - generic [ref=e95]:
                - button "Лекция 2.docx" [ref=e96] [cursor=pointer]
                - generic [ref=e97]: —
              - generic [ref=e98]:
                - generic [ref=e99]: —
                - generic [ref=e100]: —
              - generic [ref=e101]: Математика
              - button "Высшая математика" [ref=e104] [cursor=pointer]
              - generic [ref=e110]: 01.12.2026
              - generic [ref=e114]: — стр.
              - generic [ref=e115]: "0"
              - button "Добавить материал в пространство" [ref=e123] [cursor=pointer]
            - generic [ref=e125]:
              - 'button "Предпросмотр материала: Лекция 3.txt" [ref=e126] [cursor=pointer]': TXT
              - generic [ref=e127]:
                - button "Лекция 3.txt" [ref=e128] [cursor=pointer]
                - generic [ref=e129]: —
              - generic [ref=e130]:
                - generic [ref=e131]: —
                - generic [ref=e132]: —
              - generic [ref=e133]: Математика
              - button "Высшая математика" [ref=e136] [cursor=pointer]
              - generic [ref=e142]: 01.12.2026
              - generic [ref=e146]: — стр.
              - generic [ref=e147]: "0"
              - button "Добавить материал в пространство" [ref=e155] [cursor=pointer]
  - 'dialog "Предпросмотр: Высшая математика" [ref=e158]':
    - generic [ref=e159]:
      - banner [ref=e160]:
        - button "Назад" [active] [ref=e161] [cursor=pointer]
        - 'heading "Предпросмотр: Высшая математика" [level=2] [ref=e164]'
        - button "Закрыть предпросмотр пространства" [ref=e165] [cursor=pointer]
      - generic [ref=e169]:
        - generic [ref=e175]:
          - strong [ref=e176]: Высшая математика
          - generic [ref=e177]:
            - generic [ref=e178]: Автор не указан
            - generic [ref=e179]: Математика
        - button "Добавить к себе в пространство" [ref=e180] [cursor=pointer]
      - generic [ref=e181]:
        - heading "Прикреплённые файлы (12)" [level=3] [ref=e182]
        - generic [ref=e183]:
          - button "Предыдущие файлы" [disabled] [ref=e184]
          - list [ref=e187]:
            - listitem [ref=e188]:
              - button "PDF Лекция 1.pdf Просмотр" [ref=e189] [cursor=pointer]:
                - generic [ref=e190]: PDF
                - strong [ref=e191]: Лекция 1.pdf
                - generic [ref=e192]: Просмотр
            - listitem [ref=e196]:
              - button "DOCX Лекция 2.docx Просмотр" [ref=e197] [cursor=pointer]:
                - generic [ref=e198]: DOCX
                - strong [ref=e199]: Лекция 2.docx
                - generic [ref=e200]: Просмотр
            - listitem [ref=e204]:
              - button "TXT Лекция 3.txt Просмотр" [ref=e205] [cursor=pointer]:
                - generic [ref=e206]: TXT
                - strong [ref=e207]: Лекция 3.txt
                - generic [ref=e208]: Просмотр
          - button "Следующие файлы" [ref=e212] [cursor=pointer]
      - generic [ref=e215]:
        - generic [ref=e216]:
          - heading "ИИ-Выжимки (2)" [level=3] [ref=e217]
          - paragraph [ref=e218]: Общая выжимка устарела
        - list [ref=e219]:
          - listitem [ref=e220]:
            - group [ref=e221]:
              - generic "Лекция 1.pdf" [ref=e222] [cursor=pointer]
            - button "Скопировать себе" [ref=e224] [cursor=pointer]
          - listitem [ref=e225]:
            - group [ref=e226]:
              - generic "Лекция 2.docx" [ref=e227] [cursor=pointer]
            - button "Скопировать себе" [ref=e229] [cursor=pointer]
      - generic [ref=e230]:
        - heading "Тесты для тренировки (3)" [level=3] [ref=e232]
        - list [ref=e233]:
          - listitem [ref=e234]:
            - 'link "Тест: Вводная тема (10 вопр.)" [ref=e235] [cursor=pointer]':
              - /url: /tests/test-1
            - button "Скопировать тест" [ref=e237] [cursor=pointer]
          - listitem [ref=e238]:
            - 'link "Тест: Волновые свойства (11 вопр.)" [ref=e239] [cursor=pointer]':
              - /url: /tests/test-2
            - button "Скопировать тест" [ref=e241] [cursor=pointer]
          - listitem [ref=e242]:
            - 'link "Тест: Квантование (12 вопр.)" [ref=e243] [cursor=pointer]':
              - /url: /tests/test-3
            - button "Скопировать тест" [ref=e245] [cursor=pointer]
      - button "Закрыть" [ref=e247] [cursor=pointer]
```

# Test source

```ts
  115 |               materials: { items: [], total: 0, limit: 10, offset: 0 },
  116 |               summary_status: 'not_generated',
  117 |               space_summary: null,
  118 |               tests: [],
  119 |             },
  120 |           })
  121 |         }
  122 |         return route.fulfill({
  123 |           headers,
  124 |           json: {
  125 |             ...space,
  126 |             materials: {
  127 |               items: files.slice(offset, offset + 10),
  128 |               limit: 10,
  129 |               total: files.length,
  130 |               offset,
  131 |             },
  132 |             summary_status: 'outdated',
  133 |             space_summary: null,
  134 |             summaries: [
  135 |               {
  136 |                 id: 'first-summary',
  137 |                 material_id: 'file-1',
  138 |                 content: 'Подробный конспект семестра',
  139 |               },
  140 |               {
  141 |                 id: 'second-summary',
  142 |                 material_id: 'file-2',
  143 |                 content: 'Краткая выжимка по темам лекций',
  144 |               },
  145 |             ],
  146 |             tests: ['Вводная тема', 'Волновые свойства', 'Квантование'].map(
  147 |               (topic, index) => ({
  148 |                 id: `test-${index + 1}`,
  149 |                 title: `Тест: ${topic}`,
  150 |                 questions_count: 10 + index,
  151 |               })
  152 |             ),
  153 |           },
  154 |         })
  155 |       }
  156 |       case '/api/v1/catalog/materials/file-12/preview':
  157 |         return route.fulfill({
  158 |           headers,
  159 |           contentType: 'text/plain',
  160 |           body: 'Содержимое последней лекции',
  161 |         })
  162 |       case '/api/v1/tests/test-1/copy':
  163 |         expect(request.method()).toBe('POST')
  164 |         expect(request.postDataJSON()).toEqual({ space_id: destination.id })
  165 |         return route.fulfill({ headers, status: 201, json: {} })
  166 |       case '/spaces/my-second-space/materials':
  167 |         expect(request.method()).toBe('POST')
  168 |         expect(request.postDataBuffer()?.toString('utf8')).toContain(
  169 |           'Подробный конспект семестра\n\nКопия сохранена в пространстве /spaces/my-second-space'
  170 |         )
  171 |         if (summaryUploaded) {
  172 |           return route.fulfill({ headers, status: 409, json: {} })
  173 |         }
  174 |         summaryUploaded = true
  175 |         return route.fulfill({ headers, status: 201, json: {} })
  176 |       case '/spaces/public-space/subscription':
  177 |         expect(request.method()).toBe('POST')
  178 |         if (failSubscription) {
  179 |           failSubscription = false
  180 |           return route.fulfill({
  181 |             headers,
  182 |             status: 503,
  183 |             json: { detail: 'Попробуйте ещё раз' },
  184 |           })
  185 |         }
  186 |         subscribed = true
  187 |         return route.fulfill({ headers, status: 201, json: {} })
  188 |       default:
  189 |         return route.fulfill({ headers, json: [] })
  190 |     }
  191 |   })
  192 | 
  193 |   await page.setViewportSize({ width: 1920, height: 1080 })
  194 |   await page.goto('/catalog?space_id=public-space&preview=space')
  195 |   const dialog = page.getByRole('dialog', {
  196 |     name: `Предпросмотр: ${space.title}`,
  197 |   })
  198 |   const add = dialog.getByRole('button', {
  199 |     name: 'Добавить к себе в пространство',
  200 |   })
  201 |   const next = dialog.getByRole('button', { name: 'Следующие файлы' })
  202 |   const previous = dialog.getByRole('button', { name: 'Предыдущие файлы' })
  203 | 
  204 |   await expect(
  205 |     dialog.getByRole('heading', { name: 'Прикреплённые файлы (12)' })
  206 |   ).toBeVisible()
  207 |   await expect(dialog.getByText('Общая выжимка устарела')).toBeVisible()
  208 |   await expect(
  209 |     dialog.getByRole('heading', { name: 'Тесты для тренировки (3)' })
  210 |   ).toBeVisible()
  211 |   await expect(dialog.locator('..')).toHaveCSS(
  212 |     'background-color',
  213 |     'rgba(0, 0, 0, 0.6)'
  214 |   )
> 215 |   expect(await dialog.boundingBox()).toEqual(desktopBounds)
      |                                      ^ Error: expect(received).toEqual(expected) // deep equality
  216 |   const subject = '[data-subject="math"]'
  217 |   await expect(page.locator(`main span${subject}`).first()).toBeVisible()
  218 |   const subjectTag = dialog.locator(subject).filter({ hasText: 'Математика' })
  219 |   const spaceIcon = dialog.locator(subject).filter({ has: page.locator('svg') })
  220 |   await expect(spaceIcon.locator('svg.lucide-percent')).toBeVisible()
  221 |   await expect(
  222 |     page
  223 |       .getByRole('button', { name: space.title })
  224 |       .first()
  225 |       .locator('svg.lucide-percent')
  226 |   ).toBeVisible()
  227 |   const subjectColors = await subjectTag.evaluate(tagColors)
  228 |   expect(subjectColors).toEqual(
  229 |     await page.locator(`main span${subject}`).first().evaluate(tagColors)
  230 |   )
  231 |   await expect(spaceIcon).toHaveCSS('color', subjectColors.color)
  232 |   await expect(spaceIcon).toHaveCSS(
  233 |     'background-color',
  234 |     subjectColors.backgroundColor
  235 |   )
  236 |   for (const format of ['pdf', 'docx', 'txt']) {
  237 |     const tag = `[data-format="${format}"]`
  238 |     const colorAttributes = (element: Element) => {
  239 |       const { color, backgroundColor } = getComputedStyle(element)
  240 |       return { color, backgroundColor }
  241 |     }
  242 |     expect(await dialog.locator(tag).evaluate(colorAttributes)).toEqual(
  243 |       await page.locator(`main button${tag}`).evaluate(colorAttributes)
  244 |     )
  245 |   }
  246 |   await page.screenshot({
  247 |     path: testInfo.outputPath('public-space-catalog.png'),
  248 |   })
  249 | 
  250 |   await next.click()
  251 |   await next.click()
  252 |   await next.click()
  253 |   await expect(dialog.getByRole('alert')).toContainText(
  254 |     'Не удалось загрузить следующие файлы'
  255 |   )
  256 |   await expect(
  257 |     dialog.getByRole('button', { name: /Лекция 7\.txt/ })
  258 |   ).toBeVisible()
  259 |   await next.click()
  260 |   expect(offsets).toEqual([0, 10, 10])
  261 |   await expect(next).toBeDisabled()
  262 |   await dialog.getByRole('button', { name: /Лекция 12\.txt/ }).click()
  263 |   const material = page.getByRole('dialog', { name: /Предпросмотр материала/ })
  264 |   await expect(material.getByText('Содержимое последней лекции')).toBeVisible()
  265 |   await page.keyboard.press('Escape')
  266 |   await expect(material).toHaveCount(0)
  267 |   await expect(dialog).toBeVisible()
  268 |   await previous.click()
  269 |   await expect(
  270 |     dialog.getByRole('button', { name: /Лекция 7\.txt/ })
  271 |   ).toBeVisible()
  272 | 
  273 |   const copyTestButton = dialog
  274 |     .getByRole('button', { name: 'Скопировать тест' })
  275 |     .first()
  276 |   const picker = dialog.getByRole('group', { name: 'Личные пространства' })
  277 |   const testRow = dialog
  278 |     .getByRole('listitem')
  279 |     .filter({ has: page.getByRole('button', { name: 'Скопировать тест' }) })
  280 |     .first()
  281 |   const rowBefore = await testRow.boundingBox()
  282 |   await copyTestButton.click()
  283 |   await expect(picker).toBeVisible()
  284 |   expect(await testRow.boundingBox()).toEqual(rowBefore)
  285 |   await page.keyboard.press('Escape')
  286 |   await expect(picker).toHaveCount(0)
  287 |   await expect(copyTestButton).toBeFocused()
  288 |   await expect(dialog).toBeVisible()
  289 |   await copyTestButton.click()
  290 |   await picker.getByRole('button', { name: destination.title }).click()
  291 |   const copied = page
  292 |     .locator('[data-tone="success"]')
  293 |     .filter({ hasText: 'Тест скопирован в ваше пространство' })
  294 |   await expect(copied.getByText(destination.title)).toBeVisible()
  295 | 
  296 |   const copySummaryButton = dialog
  297 |     .getByRole('button', { name: 'Скопировать себе' })
  298 |     .first()
  299 |   await copySummaryButton.click()
  300 |   await expect(picker.getByRole('button')).toHaveCount(2)
  301 |   await picker.getByRole('button', { name: summaryDestination.title }).click()
  302 |   await expect(
  303 |     page
  304 |       .locator('[data-tone="success"]')
  305 |       .filter({ hasText: 'Выжимка скопирована в ваше пространство' })
  306 |   ).toContainText(summaryDestination.title)
  307 |   expect(summaryUploaded).toBe(true)
  308 |   await expect(picker).toHaveCount(0)
  309 |   await copySummaryButton.click()
  310 |   await picker.getByRole('button', { name: summaryDestination.title }).click()
  311 |   const duplicate = page
  312 |     .locator('[data-tone="warning"]')
  313 |     .filter({ hasText: 'Выжимка уже есть в этом пространстве' })
  314 |   await expect(duplicate).toContainText(summaryDestination.title)
  315 |   await page.keyboard.press('Escape')
```