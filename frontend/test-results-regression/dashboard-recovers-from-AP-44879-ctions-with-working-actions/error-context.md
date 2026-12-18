# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: dashboard.spec.ts >> recovers from API errors and shows empty sections with working actions
- Location: tests\dashboard.spec.ts:574:1

# Error details

```
Error: width

expect(received).toBeLessThanOrEqual(expected)

Expected: <= 4
Received:    15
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
          - strong [ref=e39]: У вас пока нет пространств
          - paragraph [ref=e40]: Создайте своё первое пространство для подготовки или добавьте готовое из публичных
          - generic [ref=e41]:
            - button "Создать пространство" [ref=e42] [cursor=pointer]
            - button "Добавить публичное" [ref=e44] [cursor=pointer]
      - region "Последние учебные материалы" [ref=e45]:
        - heading "Последние учебные материалы" [level=2] [ref=e46]
        - generic [ref=e47]:
          - strong [ref=e52]: Здесь появятся ваши недавние материалы
          - paragraph [ref=e53]: Загрузите свой первый конспект или добавьте учебный материал из Общего каталога
          - generic [ref=e54]:
            - button "Загрузить материал" [ref=e55] [cursor=pointer]
            - button "Перейти в каталог" [ref=e57] [cursor=pointer]
```

# Test source

```ts
  1   | import { expect, test, type Locator } from '@playwright/test'
  2   | 
  3   | const backend = process.env.E2E_BACKEND_URL ?? 'http://127.0.0.1:8786'
  4   | const userId = '084b2804-5c45-461f-af6d-2dfb6b846247'
  5   | const subjects = [
  6   |   'Математика',
  7   |   'Компьютерные науки',
  8   |   'Биология',
  9   |   'Физика',
  10  |   'Английский язык',
  11  | ]
  12  | const date = '2026-12-01T11:00:00Z'
  13  | const fileCounts = [34, 34, 46, 33, 28]
  14  | const spaces = subjects.map((title, index) => ({
  15  |   id: `space-${index}`,
  16  |   user_id: index === 1 ? 'another-user' : userId,
  17  |   subject_id: `subject-${index}`,
  18  |   title,
  19  |   subject_name: title,
  20  |   is_public: index === 1,
  21  |   is_own: index !== 1,
  22  |   materials_count: fileCounts[index],
  23  |   created_at: date,
  24  |   last_activity_at: date,
  25  | }))
  26  | const material = {
  27  |   id: 'notes',
  28  |   space_id: spaces[0].id,
  29  |   user_id: userId,
  30  |   subject_id: spaces[0].subject_id,
  31  |   subject_name: spaces[0].title,
  32  |   title: 'Дифференциальные уравнения (лекция 4)',
  33  |   description: 'Линейные неоднородные ДУ 2-го порядка',
  34  |   authors: 'Алексей П.',
  35  |   file_type: 'pdf',
  36  |   page_count: 24,
  37  |   file_size_bytes: 4096,
  38  |   file_url: null,
  39  |   is_public: true,
  40  |   created_at: '2026-12-01T10:20:00Z',
  41  |   added_at: date,
  42  | }
  43  | const recentMaterials = [
  44  |   material,
  45  |   {
  46  |     ...material,
  47  |     id: 'lecture',
  48  |     title: 'Дифференциальные уравнения (лекция 3)',
  49  |     description: 'Однородные уравнения с постоянными коэффициентами',
  50  |     page_count: 18,
  51  |     created_at: '2026-11-30T14:05:00Z',
  52  |     added_at: '2026-11-30T14:05:00Z',
  53  |   },
  54  |   {
  55  |     ...material,
  56  |     id: 'algorithms',
  57  |     space_id: spaces[1].id,
  58  |     subject_name: spaces[1].title,
  59  |     title: 'Алгоритмы и структуры данных (семестр 3)',
  60  |     description: 'Красно-черные деревья и B-деревья поиска',
  61  |     authors: 'Михаил С.',
  62  |     file_type: 'docx',
  63  |     page_count: 16,
  64  |     created_at: '2026-11-08T10:00:00Z',
  65  |     added_at: '2026-11-08T10:00:00Z',
  66  |   },
  67  | ]
  68  | 
  69  | const headers = {
  70  |   'access-control-allow-origin': '*',
  71  |   'access-control-allow-headers': 'authorization, content-type, range',
  72  |   'access-control-allow-methods': 'GET, PATCH, DELETE, OPTIONS',
  73  | }
  74  | 
  75  | test.use({
  76  |   viewport: { width: 1920, height: 1080 },
  77  |   timezoneId: 'Europe/Samara',
  78  | })
  79  | 
  80  | async function expectBounds(
  81  |   locator: Locator,
  82  |   expected: { x: number; y: number; width: number; height: number }
  83  | ) {
  84  |   const box = await locator.boundingBox()
  85  |   expect(box).not.toBeNull()
  86  |   for (const key of ['x', 'y', 'width', 'height'] as const) {
> 87  |     expect(Math.abs(box![key] - expected[key]), key).toBeLessThanOrEqual(4)
      |                                                      ^ Error: width
  88  |   }
  89  | }
  90  | 
  91  | test.beforeEach(async ({ page }) => {
  92  |   await page.addInitScript((id) => {
  93  |     localStorage.setItem(
  94  |       'studyhub-auth-session',
  95  |       JSON.stringify({
  96  |         access_token: 'dashboard-test-token',
  97  |         refresh_token: 'dashboard-test-refresh',
  98  |         expires_at: Math.floor(Date.now() / 1000) + 3600,
  99  |         user: { id, email: 'ivan@example.test', user_metadata: {} },
  100 |       })
  101 |     )
  102 |     localStorage.setItem(`studyhub:user-name:${id}`, 'Иван Иванов')
  103 |   }, userId)
  104 | })
  105 | 
  106 | test('aggregates recent data and opens a material or either kind of space', async ({
  107 |   page,
  108 | }, testInfo) => {
  109 |   await page.clock.setFixedTime(new Date(date))
  110 |   let release = () => {}
  111 |   const ready = new Promise<void>((resolve) => {
  112 |     release = resolve
  113 |   })
  114 |   const requests: string[] = []
  115 |   let ownSpace = { ...spaces[0] }
  116 |   let hasOriginalFiles = true
  117 |   let deleted = false
  118 |   await page.route(`${backend}/**`, async (route) => {
  119 |     const request = route.request()
  120 |     if (request.method() === 'OPTIONS')
  121 |       return route.fulfill({ status: 204, headers })
  122 |     const url = new URL(request.url())
  123 |     const path = url.pathname
  124 |     requests.push(path)
  125 |     if (path === '/api/v1/dashboard') {
  126 |       expect(await request.headerValue('authorization')).toBe(
  127 |         'Bearer dashboard-test-token'
  128 |       )
  129 |       await ready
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
```