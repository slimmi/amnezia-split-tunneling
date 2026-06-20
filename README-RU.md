[English](README.md) | **Русский**

# Amnezia .RU без VPN

## TL;DR

[Скачать готовый список Amnezia .RU без VPN](https://github.com/slimmi/amnezia-split-tunneling/releases/download/v1.0.0/amnezia-ru-direct.ip-list.json)

CLI-утилита на Node.js для генерации `ip-list.json`, который можно использовать в Amnezia VPN для раздельной маршрутизации трафика.

По умолчанию профиль `ru-direct` объединяет российские IPv4-подсети из MaxMind GeoLite2 с локальными подсетями. IPdeny используется как резервный источник. Полученный список предназначен для направления этого трафика в обход VPN.

## Требования

- Node.js 20.12 или новее;
- npm;
- бесплатная учётная запись MaxMind и ключ GeoLite2 для основного источника;
- доступ к MaxMind или резервному `www.ipdeny.com` при обновлении кэша.

## Установка

Установите зависимости:

```bash
npm install
```

Чтобы команда `amnezia-split` была доступна глобально, создайте локальную npm-ссылку:

```bash
npm link
```

После этого утилиту можно запускать так:

```bash
amnezia-split build ru-direct
```

Без `npm link` используйте прямой запуск через Node.js:

```bash
node ./src/cli.js list
```

```bash
node ./src/cli.js build ru-direct
```

Все команды нужно выполнять из корня проекта, если путь к конфигурации не указан явно.

## Просмотр профилей

```bash
amnezia-split list
```

Для другого файла конфигурации:

```bash
amnezia-split list --config ./configs/custom.yaml
```

## Сборка списка

```bash
amnezia-split build ru-direct
```

По умолчанию результат будет записан в:

```text
dist/ru-direct.ip-list.json
```

Файл содержит список IPv4-подсетей в формате импорта AmneziaVPN:

```json
[
  { "hostname": "2.56.24.0/22", "ip": "" },
  { "hostname": "10.0.0.0/8", "ip": "" }
]
```

Обычный массив строк не подходит для импорта: AmneziaVPN ожидает у каждой
записи поля `hostname` и `ip`.

## Импорт списка в AmneziaVPN

Перед настройкой отключитесь от VPN и соберите список командой
`amnezia-split build ru-direct`. Затем импортируйте созданный файл:

1. На главном экране AmneziaVPN нажмите **Split tunneling disabled**.

   ![Открытие настроек раздельного туннелирования](docs/step-01.png)

2. Откройте **Site-based split tunneling**.

   ![Выбор раздельного туннелирования по сайтам](docs/step-02.png)

3. В списке режимов выберите **Addresses from the list should not be accessed
   via VPN**. В этом режиме российские и локальные подсети из сгенерированного
   списка будут открываться напрямую, в обход VPN.

   ![Выбор режима обхода VPN](docs/step-03.png)

4. Откройте меню дополнительных действий и нажмите **Import**.

   ![Меню импорта списка](docs/step-04.png)

5. Выберите **Replace site list**, чтобы заменить текущий список адресов.

   ![Замена текущего списка](docs/step-05.png)

6. В каталоге проекта откройте папку `dist` и выберите файл
   `ru-direct.ip-list.json`.

   ![Выбор сгенерированного файла](docs/step-06.png)

7. Убедитесь, что адреса появились в списке, включите переключатель **Split
   tunneling**, вернитесь на главный экран и подключитесь к VPN.

   ![Включённое раздельное туннелирование](docs/step-07.png)

## Параметры сборки

Указать путь к итоговому JSON:

```bash
amnezia-split build ru-direct --out dist/ip-list.json
```

Дополнительно сохранить обычный текстовый список, по одной подсети в строке:

```bash
amnezia-split build ru-direct --txt dist/ru-direct.txt
```

Создать отчёт с указанием источника каждой подсети:

```bash
amnezia-split build ru-direct --explain dist/ru-direct.explain.txt
```

Можно использовать несколько параметров одновременно:

```bash
amnezia-split build ru-direct \
  --out dist/ru-direct.ip-list.json \
  --txt dist/ru-direct.txt \
  --explain dist/ru-direct.explain.txt
```

Собрать профиль без чтения существующего кэша и заново скачать данные:

```bash
amnezia-split build ru-direct --no-cache
```

Использовать другой файл конфигурации:

```bash
amnezia-split build custom-profile --config ./configs/custom.yaml
```

Полный список параметров:

```bash
amnezia-split build --help
```

## Конфигурация

По умолчанию используется файл `amnezia-split.yaml` из текущего каталога:

```yaml
profiles:
  ru-direct:
    description: "RU and local/private networks bypass VPN"
    mode: bypass-vpn
    include:
      - geoip:ru
      - geoip:private
    # Не направлять этот адрес в обход VPN, даже если он входит в geoip:ru.
    exclude:
      - cidr:203.0.113.10/32
    # Домены разрешаются в текущие IPv4-адреса при сборке.
    domains:
      - gosuslugi.ru

sources:
  geoip:
    provider: maxmind
    fallbackProvider: ipdeny
    maxmind:
      cacheTtlHours: 168
    ipdeny:
      aggregated: true
      cacheTtlHours: 24
  url:
    cacheTtlHours: 24
  dns:
    cacheTtlHours: 1
```

Поля профиля:

- `description` — описание, отображаемое командой `list`;
- `mode` — назначение профиля, выводимое в консоли и отчёте `--explain`;
- `include` — правила, из которых собирается список;
- `exclude` — подсети, которые нужно вычесть из результата;
- `domains` — домены, текущие IPv4-адреса которых нужно добавить как `/32`.

Поле `mode` не меняет формат итогового файла. Направление трафика по списку — через VPN или в обход VPN — нужно выбрать в настройках раздельного туннелирования Amnezia.

Поддерживаемые правила:

- `geoip:ru` — IPv4-подсети страны по двухбуквенному коду; например, `geoip:kz` или `geoip:de`;
- `geoip:private` — LAN, CGNAT, link-local и multicast IPv4-подсети;
- `geoip:special` — loopback, тестовые и зарезервированные IPv4-подсети;
- `cidr:192.0.2.0/24` — одна явно заданная подсеть;
- `file:rules/custom.txt` — CIDR из локального текстового файла;
- `url:https://example.org/networks.txt` — CIDR из удалённого текстового файла;
- `domain:example.org` — текущие A-записи домена в виде маршрутов `/32`.

Локальный файл должен содержать по одному CIDR в строке. Пустые строки и строки, начинающиеся с `#`, игнорируются:

```text
# Корпоративные сети
192.0.2.0/24
198.51.100.10/32
```

Относительный путь в правиле `file:` считается от каталога, в котором находится YAML-конфигурация.

Все типы правил можно использовать как в `include`, так и в `exclude`. Исключение работает и для адреса внутри более широкой подсети: например, `/32` VPN-сервера будет корректно вычтен из соответствующего диапазона `geoip:ru`.

### Домены

Домены можно перечислять отдельным полем:

```yaml
profiles:
  ru-services:
    include:
      - geoip:private
    domains:
      - avito.st
      - gosuslugi.ru
      - esia.gosuslugi.ru
```

Во время сборки выполняется DNS-запрос только для IPv4. Полученные адреса кэшируются и добавляются в итоговый список как `/32`.

Это не полный аналог `geosite` из V2Ray: Amnezia маршрутизирует IP, а не проверяет доменное имя при каждом подключении. Адреса CDN могут изменяться или использоваться несколькими сайтами, поэтому доменные правила лучше применять к небольшому списку важных сервисов и регулярно пересобирать профиль.

Настройки источника:

- `provider` — основной GeoIP-провайдер; по умолчанию `maxmind`;
- `fallbackProvider` — резервный провайдер; по умолчанию `ipdeny`;
- `sources.geoip.maxmind.cacheTtlHours` — срок действия кэша MaxMind; по умолчанию 168 часов;
- `sources.geoip.ipdeny.aggregated` — использовать агрегированные списки IPdeny; по умолчанию `true`;
- `sources.geoip.ipdeny.cacheTtlHours` — срок действия кэша IPdeny; по умолчанию 24 часа;
- `sources.url.cacheTtlHours` — срок действия кэша удалённых CIDR-списков; по умолчанию 24 часа;
- `sources.dns.cacheTtlHours` — срок действия DNS-кэша; по умолчанию 1 час.

### MaxMind GeoLite2

Создайте бесплатную учётную запись и license key MaxMind. Скопируйте шаблон переменных окружения:

```bash
cp .env.example .env
```

Заполните `.env`:

```dotenv
MAXMIND_ACCOUNT_ID=your-account-id
MAXMIND_LICENSE_KEY=your-license-key
```

CLI автоматически загружает `.env` из текущего каталога:

```bash
amnezia-split build ru-direct
```

Файл `.env` игнорируется Git. Credentials не записываются в кэш или выходные файлы. Если MaxMind недоступен и свежего кэша MaxMind нет, сборка автоматически переключается на IPdeny и показывает предупреждение. Оно также записывается в отчёт `--explain`.

Можно добавить собственный профиль:

```yaml
profiles:
  kz-direct:
    description: "Kazakhstan and local networks bypass VPN"
    mode: bypass-vpn
    include:
      - geoip:kz
      - geoip:private
```

После этого выполните:

```bash
amnezia-split build kz-direct
```

## Кэш

Загруженные списки сохраняются в `.cache/maxmind`, `.cache/ipdeny` и `.cache/url`, результаты DNS — в `.cache/dns`. Пока кэш не устарел, повторная сборка не требует загрузки данных из сети.

Параметр `--no-cache` отключает чтение кэша, но успешно загруженный и проверенный список всё равно сохраняется для следующих запусков.

## Проверка проекта

Запуск автоматических тестов:

```bash
npm test
```

Быстрая сборка стандартного профиля также доступна через npm-скрипт:

```bash
npm run build:ru
```
