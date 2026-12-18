# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: public-space-preview.spec.ts >> public space preview paginates API materials and supports file preview, copying and subscribing
- Location: tests\public-space-preview.spec.ts:49:1

# Error details

```
Error: locator.evaluate: Error: strict mode violation: getByRole('dialog', { name: 'Предпросмотр: Высшая математика' }).locator('[data-subject="math"]').filter({ hasText: 'Математика' }) resolved to 2 elements:
    1) <strong data-subject="math">Высшая математика</strong> aka getByRole('dialog', { name: 'Предпросмотр: Высшая математика' }).getByText('Высшая математика', { exact: true })
    2) <span data-subject="math" class="_subjectPill_hijag_223">Математика</span> aka getByRole('dialog', { name: 'Предпросмотр: Высшая математика' }).getByText('Математика', { exact: true })

Call log:
  - waiting for getByRole('dialog', { name: 'Предпросмотр: Высшая математика' }).locator('[data-subject="math"]').filter({ hasText: 'Математика' })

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
          - group "Предметы" [ref=e40]:
            - button "Все" [pressed] [ref=e41] [cursor=pointer]
            - button "Математика" [ref=e42] [cursor=pointer]
          - button [ref=e48] [cursor=pointer]:
            - generic [ref=e50]:
              - text: "Сортировка:"
              - strong [ref=e51]: По дате загрузки
        - region "Список материалов каталога" [ref=e54]:
          - table "Материалы общего каталога" [ref=e56]:
            - rowgroup [ref=e57]:
              - row "Формат Название материала Автор Предмет / раздел Пространство Дата загрузки Объём Добавления Действия" [ref=e58]:
                - columnheader "Формат" [ref=e59]
                - columnheader "Название материала" [ref=e60]
                - columnheader "Автор" [ref=e61]
                - columnheader "Предмет / раздел" [ref=e62]
                - columnheader "Пространство" [ref=e63]
                - columnheader "Дата загрузки" [ref=e64]:
                  - button "Дата загрузки" [pressed] [ref=e65] [cursor=pointer]
                - columnheader "Объём" [ref=e68]:
                  - button "Объём" [ref=e69] [cursor=pointer]
                - columnheader "Добавления" [ref=e72]:
                  - button "Добавления" [ref=e73] [cursor=pointer]
                - columnheader "Действия"
            - rowgroup [ref=e77]:
              - row [ref=e78]:
                - cell [ref=e79]:
                  - 'button "Предпросмотр материала: Лекция 1.pdf" [ref=e80] [cursor=pointer]': PDF
                - cell [ref=e81]:
                  - button "Лекция 1.pdf" [ref=e83] [cursor=pointer]
                - cell "—" [ref=e84]
                - cell "Математика" [ref=e87]
                - cell [ref=e89]:
                  - button "Высшая математика" [ref=e90] [cursor=pointer]
                - cell [ref=e96]:
                  - time [ref=e97]: 01.12.2026
                - cell "—" [ref=e100]
                - cell "0" [ref=e101]
                - cell [ref=e108]:
                  - button "Добавить материал в пространство" [ref=e110] [cursor=pointer]
              - row [ref=e112]:
                - cell [ref=e113]:
                  - 'button "Предпросмотр материала: Лекция 2.docx" [ref=e114] [cursor=pointer]': DOCX
                - cell [ref=e115]:
                  - button "Лекция 2.docx" [ref=e117] [cursor=pointer]
                - cell "—" [ref=e118]
                - cell "Математика" [ref=e121]
                - cell [ref=e123]:
                  - button "Высшая математика" [ref=e124] [cursor=pointer]
                - cell [ref=e130]:
                  - time [ref=e131]: 01.12.2026
                - cell "—" [ref=e134]
                - cell "0" [ref=e135]
                - cell [ref=e142]:
                  - button "Добавить материал в пространство" [ref=e144] [cursor=pointer]
              - row [ref=e146]:
                - cell [ref=e147]:
                  - 'button "Предпросмотр материала: Лекция 3.txt" [ref=e148] [cursor=pointer]': TXT
                - cell [ref=e149]:
                  - button "Лекция 3.txt" [ref=e151] [cursor=pointer]
                - cell "—" [ref=e152]
                - cell "Математика" [ref=e155]
                - cell [ref=e157]:
                  - button "Высшая математика" [ref=e158] [cursor=pointer]
                - cell [ref=e164]:
                  - time [ref=e165]: 01.12.2026
                - cell "—" [ref=e168]
                - cell "0" [ref=e169]
                - cell [ref=e176]:
                  - button "Добавить материал в пространство" [ref=e178] [cursor=pointer]
  - 'dialog "Предпросмотр: Высшая математика" [ref=e182]':
    - generic [ref=e183]:
      - banner [ref=e184]:
        - button "Назад" [active] [ref=e185] [cursor=pointer]
        - 'heading "Предпросмотр: Высшая математика" [level=2] [ref=e188]'
        - button "Закрыть предпросмотр пространства" [ref=e189] [cursor=pointer]
      - generic [ref=e193]:
        - generic [ref=e199]:
          - strong [ref=e200]: Высшая математика
          - generic [ref=e201]:
            - generic [ref=e202]: Автор не указан
            - generic [ref=e203]: Математика
        - button "Добавить пространство" [ref=e204] [cursor=pointer]
      - generic [ref=e205]:
        - heading "Прикреплённые файлы (12)" [level=3] [ref=e206]
        - generic [ref=e207]:
          - button "Предыдущие файлы" [disabled] [ref=e208]
          - list [ref=e211]:
            - listitem [ref=e212]:
              - button "PDF Лекция 1.pdf Просмотр" [ref=e213] [cursor=pointer]:
                - generic [ref=e214]: PDF
                - strong [ref=e215]: Лекция 1.pdf
                - generic [ref=e216]: Просмотр
            - listitem [ref=e220]:
              - button "DOCX Лекция 2.docx Просмотр" [ref=e221] [cursor=pointer]:
                - generic [ref=e222]: DOCX
                - strong [ref=e223]: Лекция 2.docx
                - generic [ref=e224]: Просмотр
            - listitem [ref=e228]:
              - button "TXT Лекция 3.txt Просмотр" [ref=e229] [cursor=pointer]:
                - generic [ref=e230]: TXT
                - strong [ref=e231]: Лекция 3.txt
                - generic [ref=e232]: Просмотр
          - button "Следующие файлы" [ref=e236] [cursor=pointer]
      - generic [ref=e239]:
        - generic [ref=e240]:
          - heading "ИИ-Выжимки (2)" [level=3] [ref=e241]
          - paragraph [ref=e242]: Общая выжимка устарела
        - list [ref=e243]:
          - listitem [ref=e244]:
            - group [ref=e245]:
              - generic "Лекция 1.pdf" [ref=e246] [cursor=pointer]
            - button "Скопировать себе" [ref=e248] [cursor=pointer]
          - listitem [ref=e249]:
            - group [ref=e250]:
              - generic "Лекция 2.docx" [ref=e251] [cursor=pointer]
            - button "Скопировать себе" [ref=e253] [cursor=pointer]
      - generic [ref=e254]:
        - heading "Тесты для тренировки (3)" [level=3] [ref=e256]
        - list [ref=e257]:
          - listitem [ref=e258]:
            - 'link "Тест: Вводная тема (10 вопр.)" [ref=e259] [cursor=pointer]':
              - /url: /tests/test-1
            - button "Скопировать тест" [ref=e261] [cursor=pointer]
          - listitem [ref=e262]:
            - 'link "Тест: Волновые свойства (11 вопр.)" [ref=e263] [cursor=pointer]':
              - /url: /tests/test-2
            - button "Скопировать тест" [ref=e265] [cursor=pointer]
          - listitem [ref=e266]:
            - 'link "Тест: Квантование (12 вопр.)" [ref=e267] [cursor=pointer]':
              - /url: /tests/test-3
            - button "Скопировать тест" [ref=e269] [cursor=pointer]
      - button "Закрыть" [ref=e271] [cursor=pointer]
```

# Test source

```ts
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
  199 |     name: 'Добавить пространство',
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
  215 |   expect(await dialog.boundingBox()).toEqual(desktopBounds)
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
> 227 |   const subjectColors = await subjectTag.evaluate(tagColors)
      |                                          ^ Error: locator.evaluate: Error: strict mode violation: getByRole('dialog', { name: 'Предпросмотр: Высшая математика' }).locator('[data-subject="math"]').filter({ hasText: 'Математика' }) resolved to 2 elements:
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
  316 |   await add.click()
  317 |   await expect(page.getByText('Не удалось добавить пространство')).toBeVisible()
  318 |   await expect(add).toBeEnabled()
  319 |   await add.click()
  320 |   await expect(
  321 |     page.getByText('Пространство добавлено', { exact: true }).last()
  322 |   ).toBeVisible()
  323 |   await expect(add).toHaveCount(0)
  324 |   expect(subscribed).toBe(true)
  325 | 
  326 |   await page.setViewportSize({ width: 390, height: 720 })
  327 |   await expect(dialog).toBeVisible()
```