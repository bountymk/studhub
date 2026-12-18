# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: catalog.spec.ts >> catalog keeps the table outline on the header and loads every public page of a space
- Location: tests\catalog.spec.ts:31:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 0

@@ -1,10 +1,9 @@
  Array [
    0,
    1,
    2,
-   3,
    4,
    5,
    6,
    7,
    8,
```

# Page snapshot

```yaml
- generic [ref=f1e3]:
  - complementary [ref=f1e4]:
    - button "STUDHUB — главная" [ref=f1e5] [cursor=pointer]: STUDHUB
    - navigation "Основная навигация" [ref=f1e6]:
      - button "Главная" [ref=f1e7] [cursor=pointer]
      - button "Каталог" [ref=f1e12] [cursor=pointer]
      - button "Пространства" [ref=f1e19] [cursor=pointer]
    - button "Загрузить материал" [ref=f1e24] [cursor=pointer]
  - main [ref=f1e27]:
    - generic [ref=f1e28]:
      - searchbox "Поиск по документам и предметам" [ref=f1e33]
      - button "Профиль пользователя catalog" [ref=f1e35] [cursor=pointer]:
        - generic [ref=f1e36]: CA
    - generic [ref=f1e37]:
      - heading "Публичные материалы пространства «Квантовая физика»" [level=1] [ref=f1e38]
      - generic [ref=f1e39]:
        - generic [ref=f1e40]:
          - button "Все" [ref=f1e41] [cursor=pointer]
          - button "Физика" [ref=f1e42] [cursor=pointer]
        - generic [ref=f1e43]:
          - button "По дате загрузки (сначала новые)" [expanded] [active] [ref=f1e44] [cursor=pointer]
          - generic [ref=f1e50]:
            - button "По дате загрузки (сначала новые)" [ref=f1e51] [cursor=pointer]
            - button "По дате загрузки (сначала старые)" [ref=f1e55] [cursor=pointer]
            - button "По названию (А — Я)" [ref=f1e57] [cursor=pointer]
            - button "По названию (Я — А)" [ref=f1e59] [cursor=pointer]
            - button "По популярности" [ref=f1e61] [cursor=pointer]
            - button "По объёму" [ref=f1e63] [cursor=pointer]
      - generic [ref=f1e65]:
        - generic [ref=f1e66]:
          - generic [ref=f1e67]: ФОРМАТ
          - generic [ref=f1e68]: НАЗВАНИЕ МАТЕРИАЛА
          - generic [ref=f1e69]: АВТОР
          - generic [ref=f1e70]: ПРЕДМЕТ / РАЗДЕЛ
          - generic [ref=f1e71]: ПРОСТРАНСТВО
          - generic [ref=f1e72]: ДАТА ЗАГРУЗКИ ↓
          - generic [ref=f1e73]: ОБЪЁМ ↓
          - generic [ref=f1e74]: ДОБАВЛЕНИЯ ↓
        - generic [ref=f1e75]:
          - generic [ref=f1e76]:
            - 'button "Предпросмотр материала: Лекция 1" [ref=f1e77] [cursor=pointer]': TXT
            - generic [ref=f1e78]:
              - button "Лекция 1" [ref=f1e79] [cursor=pointer]
              - generic [ref=f1e80]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e81]:
              - generic [ref=f1e82]: АА
              - generic [ref=f1e83]: Александр Александрович Александр Александрович Александр Александрович Александр Александрович Александр Александрович
            - generic: Физика
            - button "Квантовая физика" [ref=f1e86] [cursor=pointer]
            - generic [ref=f1e92]: 01.12.2026
            - generic [ref=f1e96]: — стр.
            - generic [ref=f1e97]: "0"
            - button "Добавить материал в пространство" [ref=f1e105] [cursor=pointer]
          - generic [ref=f1e107]:
            - 'button "Предпросмотр материала: Лекция 2" [ref=f1e108] [cursor=pointer]': TXT
            - generic [ref=f1e109]:
              - button "Лекция 2" [ref=f1e110] [cursor=pointer]
              - generic [ref=f1e111]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e112]:
              - generic [ref=f1e113]: —
              - generic [ref=f1e114]: —
            - generic: Физика
            - button "Квантовая физика" [ref=f1e117] [cursor=pointer]
            - generic [ref=f1e123]: 01.12.2026
            - generic [ref=f1e127]: — стр.
            - generic [ref=f1e128]: "0"
            - button "Добавить материал в пространство" [ref=f1e136] [cursor=pointer]
          - generic [ref=f1e138]:
            - 'button "Предпросмотр материала: Лекция 3" [ref=f1e139] [cursor=pointer]': TXT
            - generic [ref=f1e140]:
              - button "Лекция 3" [ref=f1e141] [cursor=pointer]
              - generic [ref=f1e142]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e143]:
              - generic [ref=f1e144]: —
              - generic [ref=f1e145]: —
            - generic: Физика
            - button "Квантовая физика" [ref=f1e148] [cursor=pointer]
            - generic [ref=f1e154]: 01.12.2026
            - generic [ref=f1e158]: — стр.
            - generic [ref=f1e159]: "0"
            - button "Добавить материал в пространство" [ref=f1e167] [cursor=pointer]
          - generic [ref=f1e169]:
            - 'button "Предпросмотр материала: Лекция 4" [ref=f1e170] [cursor=pointer]': TXT
            - generic [ref=f1e171]:
              - button "Лекция 4" [ref=f1e172] [cursor=pointer]
              - generic [ref=f1e173]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e174]:
              - generic [ref=f1e175]: —
              - generic [ref=f1e176]: —
            - generic: Физика
            - button "Квантовая физика" [ref=f1e179] [cursor=pointer]
            - generic [ref=f1e185]: 01.12.2026
            - generic [ref=f1e189]: — стр.
            - generic [ref=f1e190]: "0"
            - button "Добавить материал в пространство" [ref=f1e198] [cursor=pointer]
          - generic [ref=f1e200]:
            - 'button "Предпросмотр материала: Лекция 5" [ref=f1e201] [cursor=pointer]': TXT
            - generic [ref=f1e202]:
              - button "Лекция 5" [ref=f1e203] [cursor=pointer]
              - generic [ref=f1e204]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e205]:
              - generic [ref=f1e206]: —
              - generic [ref=f1e207]: —
            - generic: Физика
            - button "Квантовая физика" [ref=f1e210] [cursor=pointer]
            - generic [ref=f1e216]: 01.12.2026
            - generic [ref=f1e220]: — стр.
            - generic [ref=f1e221]: "0"
            - button "Добавить материал в пространство" [ref=f1e229] [cursor=pointer]
          - generic [ref=f1e231]:
            - 'button "Предпросмотр материала: Лекция 6" [ref=f1e232] [cursor=pointer]': TXT
            - generic [ref=f1e233]:
              - button "Лекция 6" [ref=f1e234] [cursor=pointer]
              - generic [ref=f1e235]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e236]:
              - generic [ref=f1e237]: —
              - generic [ref=f1e238]: —
            - generic: Физика
            - button "Квантовая физика" [ref=f1e241] [cursor=pointer]
            - generic [ref=f1e247]: 01.12.2026
            - generic [ref=f1e251]: — стр.
            - generic [ref=f1e252]: "0"
            - button "Добавить материал в пространство" [ref=f1e260] [cursor=pointer]
          - generic [ref=f1e262]:
            - 'button "Предпросмотр материала: Лекция 7" [ref=f1e263] [cursor=pointer]': TXT
            - generic [ref=f1e264]:
              - button "Лекция 7" [ref=f1e265] [cursor=pointer]
              - generic [ref=f1e266]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e267]:
              - generic [ref=f1e268]: —
              - generic [ref=f1e269]: —
            - generic: Физика
            - button "Квантовая физика" [ref=f1e272] [cursor=pointer]
            - generic [ref=f1e278]: 01.12.2026
            - generic [ref=f1e282]: — стр.
            - generic [ref=f1e283]: "0"
            - button "Добавить материал в пространство" [ref=f1e291] [cursor=pointer]
          - generic [ref=f1e293]:
            - 'button "Предпросмотр материала: Лекция 8" [ref=f1e294] [cursor=pointer]': TXT
            - generic [ref=f1e295]:
              - button "Лекция 8" [ref=f1e296] [cursor=pointer]
              - generic [ref=f1e297]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e298]:
              - generic [ref=f1e299]: —
              - generic [ref=f1e300]: —
            - generic: Физика
            - button "Квантовая физика" [ref=f1e303] [cursor=pointer]
            - generic [ref=f1e309]: 01.12.2026
            - generic [ref=f1e313]: — стр.
            - generic [ref=f1e314]: "0"
            - button "Добавить материал в пространство" [ref=f1e322] [cursor=pointer]
          - generic [ref=f1e324]:
            - 'button "Предпросмотр материала: Лекция 9" [ref=f1e325] [cursor=pointer]': TXT
            - generic [ref=f1e326]:
              - button "Лекция 9" [ref=f1e327] [cursor=pointer]
              - generic [ref=f1e328]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e329]:
              - generic [ref=f1e330]: —
              - generic [ref=f1e331]: —
            - generic: Физика
            - button "Квантовая физика" [ref=f1e334] [cursor=pointer]
            - generic [ref=f1e340]: 01.12.2026
            - generic [ref=f1e344]: — стр.
            - generic [ref=f1e345]: "0"
            - button "Добавить материал в пространство" [ref=f1e353] [cursor=pointer]
          - generic [ref=f1e355]:
            - 'button "Предпросмотр материала: Лекция 10" [ref=f1e356] [cursor=pointer]': TXT
            - generic [ref=f1e357]:
              - button "Лекция 10" [ref=f1e358] [cursor=pointer]
              - generic [ref=f1e359]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e360]:
              - generic [ref=f1e361]: —
              - generic [ref=f1e362]: —
            - generic: Физика
            - button "Квантовая физика" [ref=f1e365] [cursor=pointer]
            - generic [ref=f1e371]: 01.12.2026
            - generic [ref=f1e375]: — стр.
            - generic [ref=f1e376]: "0"
            - button "Добавить материал в пространство" [ref=f1e384] [cursor=pointer]
          - generic [ref=f1e386]:
            - 'button "Предпросмотр материала: Лекция 11" [ref=f1e387] [cursor=pointer]': TXT
            - generic [ref=f1e388]:
              - button "Лекция 11" [ref=f1e389] [cursor=pointer]
              - generic [ref=f1e390]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e391]:
              - generic [ref=f1e392]: —
              - generic [ref=f1e393]: —
            - generic: Физика
            - button "Квантовая физика" [ref=f1e396] [cursor=pointer]
            - generic [ref=f1e402]: 01.12.2026
            - generic [ref=f1e406]: — стр.
            - generic [ref=f1e407]: "0"
            - button "Добавить материал в пространство" [ref=f1e415] [cursor=pointer]
          - generic [ref=f1e417]:
            - 'button "Предпросмотр материала: Лекция 12" [ref=f1e418] [cursor=pointer]': TXT
            - generic [ref=f1e419]:
              - button "Лекция 12" [ref=f1e420] [cursor=pointer]
              - generic [ref=f1e421]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e422]:
              - generic [ref=f1e423]: —
              - generic [ref=f1e424]: —
            - generic: Физика
            - button "Квантовая физика" [ref=f1e427] [cursor=pointer]
            - generic [ref=f1e433]: 01.12.2026
            - generic [ref=f1e437]: — стр.
            - generic [ref=f1e438]: "0"
            - button "Добавить материал в пространство" [ref=f1e446] [cursor=pointer]
          - generic [ref=f1e448]:
            - 'button "Предпросмотр материала: Лекция 13" [ref=f1e449] [cursor=pointer]': TXT
            - generic [ref=f1e450]:
              - button "Лекция 13" [ref=f1e451] [cursor=pointer]
              - generic [ref=f1e452]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e453]:
              - generic [ref=f1e454]: —
              - generic [ref=f1e455]: —
            - generic: Физика
            - button "Квантовая физика" [ref=f1e458] [cursor=pointer]
            - generic [ref=f1e464]: 01.12.2026
            - generic [ref=f1e468]: — стр.
            - generic [ref=f1e469]: "0"
            - button "Добавить материал в пространство" [ref=f1e477] [cursor=pointer]
          - generic [ref=f1e479]:
            - 'button "Предпросмотр материала: Лекция 14" [ref=f1e480] [cursor=pointer]': TXT
            - generic [ref=f1e481]:
              - button "Лекция 14" [ref=f1e482] [cursor=pointer]
              - generic [ref=f1e483]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e484]:
              - generic [ref=f1e485]: —
              - generic [ref=f1e486]: —
            - generic: Физика
            - button "Квантовая физика" [ref=f1e489] [cursor=pointer]
            - generic [ref=f1e495]: 01.12.2026
            - generic [ref=f1e499]: — стр.
            - generic [ref=f1e500]: "0"
            - button "Добавить материал в пространство" [ref=f1e508] [cursor=pointer]
          - generic [ref=f1e510]:
            - 'button "Предпросмотр материала: Лекция 15" [ref=f1e511] [cursor=pointer]': TXT
            - generic [ref=f1e512]:
              - button "Лекция 15" [ref=f1e513] [cursor=pointer]
              - generic [ref=f1e514]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e515]:
              - generic [ref=f1e516]: —
              - generic [ref=f1e517]: —
            - generic: Физика
            - button "Квантовая физика" [ref=f1e520] [cursor=pointer]
            - generic [ref=f1e526]: 01.12.2026
            - generic [ref=f1e530]: — стр.
            - generic [ref=f1e531]: "0"
            - button "Добавить материал в пространство" [ref=f1e539] [cursor=pointer]
          - generic [ref=f1e541]:
            - 'button "Предпросмотр материала: Лекция 16" [ref=f1e542] [cursor=pointer]': TXT
            - generic [ref=f1e543]:
              - button "Лекция 16" [ref=f1e544] [cursor=pointer]
              - generic [ref=f1e545]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e546]:
              - generic [ref=f1e547]: —
              - generic [ref=f1e548]: —
            - generic: Физика
            - button "Квантовая физика" [ref=f1e551] [cursor=pointer]
            - generic [ref=f1e557]: 01.12.2026
            - generic [ref=f1e561]: — стр.
            - generic [ref=f1e562]: "0"
            - button "Добавить материал в пространство" [ref=f1e570] [cursor=pointer]
          - generic [ref=f1e572]:
            - 'button "Предпросмотр материала: Лекция 17" [ref=f1e573] [cursor=pointer]': TXT
            - generic [ref=f1e574]:
              - button "Лекция 17" [ref=f1e575] [cursor=pointer]
              - generic [ref=f1e576]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e577]:
              - generic [ref=f1e578]: —
              - generic [ref=f1e579]: —
            - generic: Физика
            - button "Квантовая физика" [ref=f1e582] [cursor=pointer]
            - generic [ref=f1e588]: 01.12.2026
            - generic [ref=f1e592]: — стр.
            - generic [ref=f1e593]: "0"
            - button "Добавить материал в пространство" [ref=f1e601] [cursor=pointer]
          - generic [ref=f1e603]:
            - 'button "Предпросмотр материала: Лекция 18" [ref=f1e604] [cursor=pointer]': TXT
            - generic [ref=f1e605]:
              - button "Лекция 18" [ref=f1e606] [cursor=pointer]
              - generic [ref=f1e607]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e608]:
              - generic [ref=f1e609]: —
              - generic [ref=f1e610]: —
            - generic: Физика
            - button "Квантовая физика" [ref=f1e613] [cursor=pointer]
            - generic [ref=f1e619]: 01.12.2026
            - generic [ref=f1e623]: — стр.
            - generic [ref=f1e624]: "0"
            - button "Добавить материал в пространство" [ref=f1e632] [cursor=pointer]
          - generic [ref=f1e634]:
            - 'button "Предпросмотр материала: Лекция 19" [ref=f1e635] [cursor=pointer]': TXT
            - generic [ref=f1e636]:
              - button "Лекция 19" [ref=f1e637] [cursor=pointer]
              - generic [ref=f1e638]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e639]:
              - generic [ref=f1e640]: —
              - generic [ref=f1e641]: —
            - generic: Физика
            - button "Квантовая физика" [ref=f1e644] [cursor=pointer]
            - generic [ref=f1e650]: 01.12.2026
            - generic [ref=f1e654]: — стр.
            - generic [ref=f1e655]: "0"
            - button "Добавить материал в пространство" [ref=f1e663] [cursor=pointer]
          - generic [ref=f1e665]:
            - 'button "Предпросмотр материала: Лекция 20" [ref=f1e666] [cursor=pointer]': TXT
            - generic [ref=f1e667]:
              - button "Лекция 20" [ref=f1e668] [cursor=pointer]
              - generic [ref=f1e669]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e670]:
              - generic [ref=f1e671]: —
              - generic [ref=f1e672]: —
            - generic: Физика
            - button "Квантовая физика" [ref=f1e675] [cursor=pointer]
            - generic [ref=f1e681]: 01.12.2026
            - generic [ref=f1e685]: — стр.
            - generic [ref=f1e686]: "0"
            - button "Добавить материал в пространство" [ref=f1e694] [cursor=pointer]
          - generic [ref=f1e696]:
            - 'button "Предпросмотр материала: Лекция 21" [ref=f1e697] [cursor=pointer]': TXT
            - generic [ref=f1e698]:
              - button "Лекция 21" [ref=f1e699] [cursor=pointer]
              - generic [ref=f1e700]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e701]:
              - generic [ref=f1e702]: —
              - generic [ref=f1e703]: —
            - generic: Физика
            - button "Квантовая физика" [ref=f1e706] [cursor=pointer]
            - generic [ref=f1e712]: 01.12.2026
            - generic [ref=f1e716]: — стр.
            - generic [ref=f1e717]: "0"
            - button "Добавить материал в пространство" [ref=f1e725] [cursor=pointer]
          - generic [ref=f1e727]:
            - 'button "Предпросмотр материала: Лекция 22" [ref=f1e728] [cursor=pointer]': TXT
            - generic [ref=f1e729]:
              - button "Лекция 22" [ref=f1e730] [cursor=pointer]
              - generic [ref=f1e731]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e732]:
              - generic [ref=f1e733]: —
              - generic [ref=f1e734]: —
            - generic: Физика
            - button "Квантовая физика" [ref=f1e737] [cursor=pointer]
            - generic [ref=f1e743]: 01.12.2026
            - generic [ref=f1e747]: — стр.
            - generic [ref=f1e748]: "0"
            - button "Добавить материал в пространство" [ref=f1e756] [cursor=pointer]
          - generic [ref=f1e758]:
            - 'button "Предпросмотр материала: Лекция 23" [ref=f1e759] [cursor=pointer]': TXT
            - generic [ref=f1e760]:
              - button "Лекция 23" [ref=f1e761] [cursor=pointer]
              - generic [ref=f1e762]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e763]:
              - generic [ref=f1e764]: —
              - generic [ref=f1e765]: —
            - generic: Физика
            - button "Квантовая физика" [ref=f1e768] [cursor=pointer]
            - generic [ref=f1e774]: 01.12.2026
            - generic [ref=f1e778]: — стр.
            - generic [ref=f1e779]: "0"
            - button "Добавить материал в пространство" [ref=f1e787] [cursor=pointer]
          - generic [ref=f1e789]:
            - 'button "Предпросмотр материала: Лекция 24" [ref=f1e790] [cursor=pointer]': TXT
            - generic [ref=f1e791]:
              - button "Лекция 24" [ref=f1e792] [cursor=pointer]
              - generic [ref=f1e793]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e794]:
              - generic [ref=f1e795]: —
              - generic [ref=f1e796]: —
            - generic: Физика
            - button "Квантовая физика" [ref=f1e799] [cursor=pointer]
            - generic [ref=f1e805]: 01.12.2026
            - generic [ref=f1e809]: — стр.
            - generic [ref=f1e810]: "0"
            - button "Добавить материал в пространство" [ref=f1e818] [cursor=pointer]
          - generic [ref=f1e820]:
            - 'button "Предпросмотр материала: Лекция 25" [ref=f1e821] [cursor=pointer]': TXT
            - generic [ref=f1e822]:
              - button "Лекция 25" [ref=f1e823] [cursor=pointer]
              - generic [ref=f1e824]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e825]:
              - generic [ref=f1e826]: —
              - generic [ref=f1e827]: —
            - generic: Физика
            - button "Квантовая физика" [ref=f1e830] [cursor=pointer]
            - generic [ref=f1e836]: 01.12.2026
            - generic [ref=f1e840]: — стр.
            - generic [ref=f1e841]: "0"
            - button "Добавить материал в пространство" [ref=f1e849] [cursor=pointer]
          - generic [ref=f1e851]:
            - 'button "Предпросмотр материала: Лекция 26" [ref=f1e852] [cursor=pointer]': TXT
            - generic [ref=f1e853]:
              - button "Лекция 26" [ref=f1e854] [cursor=pointer]
              - generic [ref=f1e855]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e856]:
              - generic [ref=f1e857]: —
              - generic [ref=f1e858]: —
            - generic: Физика
            - button "Квантовая физика" [ref=f1e861] [cursor=pointer]
            - generic [ref=f1e867]: 01.12.2026
            - generic [ref=f1e871]: — стр.
            - generic [ref=f1e872]: "0"
            - button "Добавить материал в пространство" [ref=f1e880] [cursor=pointer]
          - generic [ref=f1e882]:
            - 'button "Предпросмотр материала: Лекция 27" [ref=f1e883] [cursor=pointer]': TXT
            - generic [ref=f1e884]:
              - button "Лекция 27" [ref=f1e885] [cursor=pointer]
              - generic [ref=f1e886]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e887]:
              - generic [ref=f1e888]: —
              - generic [ref=f1e889]: —
            - generic: Физика
            - button "Квантовая физика" [ref=f1e892] [cursor=pointer]
            - generic [ref=f1e898]: 01.12.2026
            - generic [ref=f1e902]: — стр.
            - generic [ref=f1e903]: "0"
            - button "Добавить материал в пространство" [ref=f1e911] [cursor=pointer]
          - generic [ref=f1e913]:
            - 'button "Предпросмотр материала: Лекция 28" [ref=f1e914] [cursor=pointer]': TXT
            - generic [ref=f1e915]:
              - button "Лекция 28" [ref=f1e916] [cursor=pointer]
              - generic [ref=f1e917]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e918]:
              - generic [ref=f1e919]: —
              - generic [ref=f1e920]: —
            - generic: Физика
            - button "Квантовая физика" [ref=f1e923] [cursor=pointer]
            - generic [ref=f1e929]: 01.12.2026
            - generic [ref=f1e933]: — стр.
            - generic [ref=f1e934]: "0"
            - button "Добавить материал в пространство" [ref=f1e942] [cursor=pointer]
          - generic [ref=f1e944]:
            - 'button "Предпросмотр материала: Лекция 29" [ref=f1e945] [cursor=pointer]': TXT
            - generic [ref=f1e946]:
              - button "Лекция 29" [ref=f1e947] [cursor=pointer]
              - generic [ref=f1e948]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e949]:
              - generic [ref=f1e950]: —
              - generic [ref=f1e951]: —
            - generic: Физика
            - button "Квантовая физика" [ref=f1e954] [cursor=pointer]
            - generic [ref=f1e960]: 01.12.2026
            - generic [ref=f1e964]: — стр.
            - generic [ref=f1e965]: "0"
            - button "Добавить материал в пространство" [ref=f1e973] [cursor=pointer]
          - generic [ref=f1e975]:
            - 'button "Предпросмотр материала: Лекция 30" [ref=f1e976] [cursor=pointer]': TXT
            - generic [ref=f1e977]:
              - button "Лекция 30" [ref=f1e978] [cursor=pointer]
              - generic [ref=f1e979]: Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику. Введение в квантовую физику и статистическую механику.
            - generic [ref=f1e980]:
              - generic [ref=f1e981]: —
              - generic [ref=f1e982]: —
            - generic: Физика
            - button "Квантовая физика" [ref=f1e985] [cursor=pointer]
            - generic [ref=f1e991]: 01.12.2026
            - generic [ref=f1e995]: — стр.
            - generic [ref=f1e996]: "0"
            - button "Добавить материал в пространство" [ref=f1e1004] [cursor=pointer]
```

# Test source

```ts
  45  |   }, userId)
  46  | 
  47  |   const offsets: number[] = []
  48  |   await page.route(`${backend}/**`, async (route) => {
  49  |     const url = new URL(route.request().url())
  50  |     const headers = {
  51  |       'access-control-allow-origin': '*',
  52  |       'access-control-allow-headers': 'authorization',
  53  |     }
  54  | 
  55  |     if (route.request().method() === 'OPTIONS') {
  56  |       return route.fulfill({ status: 204, headers })
  57  |     }
  58  | 
  59  |     switch (url.pathname) {
  60  |       case '/api/v1/dashboard':
  61  |         return route.fulfill({
  62  |           headers,
  63  |           json: {
  64  |             spaces: [],
  65  |             recent_materials: [{ ...materials[0], is_public: false }],
  66  |           },
  67  |         })
  68  |       case '/spaces':
  69  |       case '/spaces/public':
  70  |         return route.fulfill({ headers, json: [space] })
  71  |       case '/subjects':
  72  |         return route.fulfill({ headers, json: [subject] })
  73  |       case '/api/v1/materials': {
  74  |         expect(url.searchParams.get('space_id')).toBe(space.id)
  75  |         const offset = Number(url.searchParams.get('offset'))
  76  |         const limit = Number(url.searchParams.get('limit'))
  77  |         offsets.push(offset)
  78  |         return route.fulfill({
  79  |           headers,
  80  |           json: {
  81  |             items: materials.slice(offset, offset + limit),
  82  |             total: materials.length,
  83  |             offset,
  84  |             limit,
  85  |           },
  86  |         })
  87  |       }
  88  |       default:
  89  |         return route.fulfill({ headers, json: [] })
  90  |     }
  91  |   })
  92  | 
  93  |   const logo = page.getByRole('button', { name: 'STUDHUB — главная' })
  94  |   const badgeColor = (element: Element) => {
  95  |     const { color, backgroundColor } = getComputedStyle(element)
  96  |     return { color, backgroundColor }
  97  |   }
  98  |   await page.goto('/')
  99  |   const homeBadge = page.locator('main [data-format="txt"]')
  100 |   await expect(homeBadge).toBeVisible()
  101 |   const color = await homeBadge.evaluate(badgeColor)
  102 |   const homeLogoBounds = await logo.boundingBox()
  103 | 
  104 |   await page.goto(`/catalog?space_id=${space.id}`)
  105 |   await expect(
  106 |     page.getByRole('heading', { name: /Публичные материалы пространства/ })
  107 |   ).toBeVisible()
  108 |   const badges = page.locator('main [data-format="txt"]')
  109 |   await expect(badges.first()).toBeVisible()
  110 |   expect(await badges.first().evaluate(badgeColor)).toEqual(color)
  111 |   expect(await logo.boundingBox()).toEqual(homeLogoBounds)
  112 | 
  113 |   const header = page.getByText('ФОРМАТ', { exact: true }).locator('..')
  114 |   await expect(header).toHaveCSS('border-top-width', '1px')
  115 |   await expect(header).toHaveCSS('border-radius', '9px')
  116 |   await expect(header.locator('..')).toHaveCSS('border-top-width', '0px')
  117 |   await page.screenshot({ path: testInfo.outputPath('catalog-1920x1080.png') })
  118 | 
  119 |   const firstRow = badges.first().locator('..')
  120 |   const sortToggle = page.getByRole('button', {
  121 |     name: 'По дате загрузки (сначала новые)',
  122 |     exact: true,
  123 |   })
  124 |   await sortToggle.click()
  125 |   const sortOption = page.getByRole('button', { name: 'По популярности' })
  126 |   for (const [width, height] of [
  127 |     [1440, 900],
  128 |     [1280, 800],
  129 |     [1180, 800],
  130 |     [768, 800],
  131 |     [1920, 1080],
  132 |   ]) {
  133 |     await test.step(`resize to ${width}×${height}`, async () => {
  134 |       await page.setViewportSize({ width, height })
  135 |       await expect(sortOption).toBeInViewport({ ratio: 1 })
  136 | 
  137 |       const columns = (element: Element) =>
  138 |         Array.from(element.children, (child, index) => {
  139 |           const { left, right, width } = child.getBoundingClientRect()
  140 |           return { index, left, right, width }
  141 |         }).filter((column) => column.width > 0)
  142 | 
  143 |       const headings = await header.evaluate(columns)
  144 |       const cells = await firstRow.evaluate(columns)
> 145 |       expect(cells.map((cell) => cell.index)).toEqual(headings.map((heading) => heading.index))
      |                                               ^ Error: expect(received).toEqual(expected) // deep equality
  146 |       for (const [index, cell] of cells.entries()) {
  147 |         expect(Math.abs(cell.left - headings[index].left)).toBeLessThanOrEqual(1)
  148 |         expect(Math.abs(cell.right - headings[index].right)).toBeLessThanOrEqual(1)
  149 |       }
  150 | 
  151 |       await expect.poll(() => page.evaluate(() => {
  152 |         const root = document.documentElement
  153 |         return root.scrollWidth - root.clientWidth
  154 |       })).toBeLessThanOrEqual(1)
  155 |       await expect(firstRow.getByRole('button', {
  156 |         name: 'Добавить материал в пространство',
  157 |       })).toBeInViewport({ ratio: 1 })
  158 |     })
  159 |   }
  160 |   await sortToggle.click()
  161 | 
  162 |   await expect(async () => {
  163 |     await badges.last().scrollIntoViewIfNeeded()
  164 |     await expect(badges).toHaveCount(62, { timeout: 500 })
  165 |   }).toPass({ timeout: 10000 })
  166 |   await expect(
  167 |     page.getByRole('button', { name: 'Лекция 62', exact: true })
  168 |   ).toBeVisible()
  169 |   expect(offsets).toEqual([0, 30, 60])
  170 | })
  171 | 
```