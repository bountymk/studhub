# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: workspace-feedback.spec.ts >> batch uploads report results and share the modal backdrop and page greeting rules
- Location: docker-smoke\workspace-feedback.spec.ts:14:1

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('dialog', { name: 'Удалить пространство?' })
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByRole('dialog', { name: 'Удалить пространство?' }) with timeout 5000ms
  - waiting for getByRole('dialog', { name: 'Удалить пространство?' })

```

# Test source

```ts
  155 |             json: { detail: 'Файл с таким содержимым уже есть в каталоге' },
  156 |           })
  157 |         if (attempts === 4)
  158 |           return route.fulfill({
  159 |             headers,
  160 |             status: 409,
  161 |             json: { detail: 'В пачке есть файлы с одинаковым содержимым' },
  162 |           })
  163 |         materials = ['lecture', 'practice'].map((title, index) => ({
  164 |           id: `material-${index}`,
  165 |           title,
  166 |           space_id: space.id,
  167 |           subject_id: space.subject_id,
  168 |           user_id: userId,
  169 |           file_type: 'txt',
  170 |           is_public: false,
  171 |           created_at: space.created_at,
  172 |         }))
  173 |         return route.fulfill({ headers, status: 201, json: materials })
  174 |       }
  175 |       default:
  176 |         return route.fulfill({ headers, json: [] })
  177 |     }
  178 |   })
  179 | 
  180 |   await page.goto('/')
  181 |   const greeting = page.getByText(/^Привет, /)
  182 |   await expect(greeting).toBeVisible()
  183 |   await page
  184 |     .getByRole('complementary')
  185 |     .getByRole('button', { name: 'Загрузить материал', exact: true })
  186 |     .click()
  187 |   const upload = page.getByRole('dialog', { name: 'Загрузка материалов' })
  188 |   await expect(upload.locator('..')).toHaveCSS(
  189 |     'background-color',
  190 |     'rgba(0, 0, 0, 0.6)'
  191 |   )
  192 |   await expect(greeting).toBeHidden()
  193 |   const picker = upload.locator('input[type="file"]')
  194 |   await expect(picker).toBeEnabled()
  195 |   const file = (name: string) => ({
  196 |     name,
  197 |     mimeType: 'text/plain',
  198 |     buffer: Buffer.from(name),
  199 |   })
  200 |   await picker.setInputFiles(
  201 |     Array.from({ length: 6 }, (_, index) => file(`${index}.txt`))
  202 |   )
  203 |   await expect(
  204 |     page.getByText('За раз можно загрузить до 5 файлов')
  205 |   ).toBeVisible()
  206 |   await page
  207 |     .getByRole('button', { name: /Закрыть уведомление.*За раз/ })
  208 |     .click()
  209 |   await picker.setInputFiles([
  210 |     file('lecture.txt'),
  211 |     file('practice.txt'),
  212 |     file('extra.txt'),
  213 |   ])
  214 |   await upload.getByRole('button', { name: 'Убрать файл extra.txt' }).click()
  215 |   await upload.getByLabel('Целевое пространство').selectOption(space.id)
  216 |   const submit = upload.getByRole('button', {
  217 |     name: 'Загрузить файлы (2)',
  218 |     exact: true,
  219 |   })
  220 |   await submit.click()
  221 |   await expect(
  222 |     page.locator('[data-tone="error"]').getByText('Хранилище недоступно')
  223 |   ).toBeVisible()
  224 |   await expect(submit).toBeEnabled()
  225 |   await submit.click()
  226 |   await expect(
  227 |     page.locator('[data-tone="warning"]').getByText('Файлы не загружены')
  228 |   ).toBeVisible()
  229 |   await expect(
  230 |     page
  231 |       .locator('[data-tone="warning"]')
  232 |       .getByText(/Дубликат файла «practice\.txt»/)
  233 |   ).toBeVisible()
  234 |   await expect(
  235 |     page.locator('[data-tone="warning"]').getByText(/lecture\.txt/)
  236 |   ).toHaveCount(0)
  237 |   await expect(submit).toBeEnabled()
  238 |   await submit.click()
  239 |   await expect(upload).toHaveCount(0)
  240 |   await expect(
  241 |     page.locator('[data-tone="success"]').getByText('Файлы загружены')
  242 |   ).toBeVisible()
  243 |   await expect(greeting).toBeVisible()
  244 |   await expect(page.getByText('2 файла', { exact: true })).toBeVisible()
  245 |   await page.screenshot({ path: testInfo.outputPath('workspace-toasts.png') })
  246 |   expect(attempts).toBe(3)
  247 | 
  248 |   await page.getByRole('button', { name: 'Пространства', exact: true }).click()
  249 |   await expect(greeting).toHaveCount(0)
  250 |   await page.getByRole('button', { name: 'Действия для Лекции' }).click()
  251 |   await page
  252 |     .getByRole('button', { name: 'Удалить', exact: true })
  253 |     .click()
  254 |   const confirm = page.getByRole('dialog', { name: 'Удалить пространство?' })
> 255 |   await expect(confirm).toBeVisible()
      |                         ^ Error: expect(locator).toBeVisible() failed
  256 |   expect(
  257 |     await confirm.evaluate(
  258 |       (element) => getComputedStyle(element, '::backdrop').backgroundColor
  259 |     )
  260 |   ).toBe('rgba(0, 0, 0, 0.6)')
  261 |   await confirm.getByRole('button', { name: 'Отмена' }).click()
  262 |   await expect(confirm).toHaveCount(0)
  263 |   await expect(
  264 |     page.getByRole('button', { name: 'Открыть пространство: Лекции' })
  265 |   ).toBeVisible()
  266 | 
  267 |   await page.goto('/spaces/my-space')
  268 |   const activeCard = page.locator(
  269 |     'article[class*="activeCard"][data-format="txt"]'
  270 |   )
  271 |   await expect(activeCard.getByText('TXT', { exact: true })).toHaveCSS(
  272 |     'color',
  273 |     'rgba(156, 163, 175, 0.22)'
  274 |   )
  275 |   await expect(activeCard).toHaveCSS('border-top-color', 'rgb(107, 114, 128)')
  276 |   await activeCard.hover()
  277 |   await expect(activeCard).toHaveCSS('border-top-color', 'rgb(107, 114, 128)')
  278 | 
  279 |   await page
  280 |     .getByRole('button', { name: 'Загрузить материал', exact: true })
  281 |     .click()
  282 |   await expect(picker).toBeEnabled()
  283 |   await picker.setInputFiles([
  284 |     file('lecture.txt'),
  285 |     { ...file('practice.txt'), buffer: Buffer.from('lecture.txt') },
  286 |   ])
  287 |   await upload.getByLabel('Целевое пространство').selectOption(space.id)
  288 |   await submit.click()
  289 |   await expect(
  290 |     page
  291 |       .locator('[data-tone="warning"]')
  292 |       .getByText(/Дубликаты файлов «lecture\.txt», «practice\.txt»/)
  293 |   ).toBeVisible()
  294 |   expect(duplicateChecks).toBe(2)
  295 | 
  296 |   await upload.getByRole('button', { name: 'Отмена', exact: true }).click()
  297 |   await page
  298 |     .getByRole('button', { name: 'Загрузить материал', exact: true })
  299 |     .click()
  300 |   await expect(picker).toBeEnabled()
  301 |   await picker.setInputFiles(file('practice.txt'))
  302 |   const replacement = upload.getByRole('button', {
  303 |     name: 'Загрузить мою версию',
  304 |   })
  305 |   await expect(replacement).toBeEnabled()
  306 |   const chooser = page.waitForEvent('filechooser')
  307 |   await replacement.click()
  308 |   const pickerForReplacement = await chooser
  309 |   expect(pickerForReplacement.isMultiple()).toBe(false)
  310 |   await pickerForReplacement.setFiles(file('practice-revised.txt'))
  311 |   await expect(upload.getByText('practice.txt', { exact: true })).toHaveCount(0)
  312 |   await expect(upload.getByLabel('Название материала')).toHaveValue(
  313 |     'practice-revised'
  314 |   )
  315 |   await upload
  316 |     .getByRole('button', { name: 'Загрузить материал', exact: true })
  317 |     .click()
  318 |   await expect(upload).toHaveCount(0)
  319 |   await expect(
  320 |     page.getByText('Материал успешно добавлен в пространство «Лекции»', {
  321 |       exact: true,
  322 |     })
  323 |   ).toBeVisible()
  324 | 
  325 |   await page.goto('/spaces/my-space')
  326 |   const generateSummary = page.getByRole('button', {
  327 |     name: 'Сгенерировать выжимку',
  328 |     exact: true,
  329 |   })
  330 |   await generateSummary.click()
  331 |   await expect(
  332 |     page
  333 |       .locator('[data-tone="error"]')
  334 |       .filter({ hasText: 'Не удалось сформировать выжимку' })
  335 |   ).toContainText('Ошибка генерации в ML-сервисе')
  336 |   await expect(generateSummary).toBeEnabled()
  337 | 
  338 |   await page
  339 |     .getByRole('button', { name: '+ Сгенерировать тест', exact: true })
  340 |     .click()
  341 |   const testDialog = page.getByRole('dialog', { name: 'Генерация теста' })
  342 |   await expect(
  343 |     testDialog.getByRole('button', { name: 'Закрыть окно' })
  344 |   ).toHaveCSS('width', '37px')
  345 |   const generateTest = testDialog.getByRole('button', {
  346 |     name: 'Сгенерировать тест',
  347 |     exact: true,
  348 |   })
  349 |   await generateTest.click()
  350 |   await expect(
  351 |     page
  352 |       .locator('[data-tone="error"]')
  353 |       .filter({ hasText: 'Не удалось сгенерировать тест' })
  354 |   ).toContainText('ML-сервис вернул ошибку генерации')
  355 |   await expect(generateTest).toBeEnabled()
```