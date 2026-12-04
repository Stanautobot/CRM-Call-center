# Тестовый стенд на Vercel (бесплатно, только демоданные)

> **Важно**
> - Только для тестирования с **демоданными**. Настоящие данные клиентов сюда не загружать: Vercel — компания из США, для рабочей системы нужен хостинг в ЕС (VPS, см. README → Deployment).
> - Бесплатный тариф Vercel (Hobby) по условиям Vercel предназначен для некоммерческого использования. Для теста подходит, для работы колл-центра — нет.
> - Сервер и база ставятся во Франкфурт (`fra1` / `eu-central-1`).

## Что понадобится
- Аккаунт GitHub с доступом к репозиторию `Stanautobot/CRM-Call-center`.
- 10–15 минут.

## Шаг 1. Аккаунт Vercel
1. Откройте https://vercel.com/signup → **Continue with GitHub**.
2. Тариф: **Hobby** (бесплатно).

## Шаг 2. Импорт проекта
1. В Vercel: **Add New… → Project**.
2. Найдите `CRM-Call-center` → **Import**.
   Если репозитория нет в списке: **Adjust GitHub App Permissions** → разрешить доступ к этому репозиторию.
3. Framework Preset: **Next.js** (определится сам). Build Command менять не нужно — он задан в `vercel.json`.
4. Раскройте **Environment Variables** и добавьте три переменные:

   | Name | Value |
   |---|---|
   | `AUTH_SECRET` | случайная строка ≥ 32 символов (см. ниже) |
   | `DEMO_SEED` | `1` |
   | `SHOW_DEMO_LOGINS` | `1` |

   **Как получить `AUTH_SECRET`:** в менеджере паролей сгенерируйте пароль из 40+ символов (буквы и цифры) или выполните в терминале `openssl rand -base64 32`. Это секрет — никому не пересылать.
5. Нажмите **Deploy**.
   **Первая сборка упадёт с ошибкой про базу данных — это нормально**, базы ещё нет. Переходите к шагу 3.

## Шаг 3. База данных (Neon Postgres, бесплатно)
1. В проекте откройте вкладку **Storage** → **Create Database** (или **Connect Database**).
2. Выберите **Neon** (Serverless Postgres) → **Continue**.
3. Регион: **Frankfurt, Germany (eu-central-1)**. Тариф: **Free**.
4. При подключении к проекту: окружения **Production, Preview, Development** — все; поле **Custom Prefix** оставьте **пустым** (нужны переменные `DATABASE_URL` и `DATABASE_URL_UNPOOLED`).
5. **Connect**.

## Шаг 4. Повторная сборка
1. Вкладка **Deployments** → у последней сборки меню **⋯** → **Redeploy**.
2. Во время сборки автоматически: создаются таблицы → загружаются демоданные (только в пустую базу) → собирается приложение.
3. Когда статус **Ready** — нажмите **Visit**. Адрес вида `https://crm-call-center-xxxx.vercel.app`.

## Шаг 5. Вход
⚠️ Пароль демо-аккаунтов `demo1234` опубликован в репозитории, поэтому **на сервере вход с ним запрещён** (разрешён только локально с `ALLOW_DEMO_PASSWORD=1`).
Свой администратор: в Vercel → Settings → Environment Variables задайте
`ADMIN_BOOTSTRAP_EMAIL` (ваш e-mail или `admin@demo.local`) и `ADMIN_BOOTSTRAP_PASSWORD` (не меньше 12 символов) → Redeploy.
При сборке этот администратор создаётся (или ему заменяется демо-пароль). Войдите, затем удалите `ADMIN_BOOTSTRAP_PASSWORD` из Vercel.
Операторам новые пароли выдаёт администратор: адрес `/admin` → «Benutzer» → «Passwort zurücksetzen».

Демо-аккаунты (только для локального запуска):

| Роль | E-mail |
|---|---|
| Оператор | `agent1@demo.local` … `agent5@demo.local` |
| Супервайзер | `supervisor@demo.local` |
| Админ | `admin@demo.local` |

Что попробовать:
- **Оператор:** «Arbeitsplatz» → вкладка «Leads»: открыть карточку клиента (нажать на имя), собрать предложение справа («+»), «✉ Angebot per E-Mail» → статус «Angebot gesendet»; «Rechnung» → «Rechnung erstellen» → «Senden» → «Rechnung gesendet»; «+ Neuer Lead»; входящий звонок — поле «Nummer des Anrufers» на «Startseite».
- **Администратор:** «Leads» → фильтр «Rechnung gesendet» → «💶 Zahlung bestätigen» → клиент в «Bestellung»; в карточке — DSGVO-выгрузка и удаление.
- **Супервайзер:** «Dashboard» (во второй вкладке войдите оператором и нажмите «Pause» — статус обновится сам), «Kampagnen» → «Leads importieren» (любой Excel с колонками «Name» и «Telefon»).
- Язык интерфейса: DE / RU / EN вверху справа.

## Особенности тестового стенда
- **Заявки с сайта** (вкладка «Leads from WS») включаются переменной `LEAD_WEBHOOK_SECRET` (случайная строка от 16 символов) в Vercel → Settings → Environment Variables, затем Redeploy. **API поставщика** (вкладка «Produkte»): ключ — отдельной переменной (имя, например, `SUPPLIER_VITALPLUS_KEY`, указываете у поставщика).
- **E-mail на стенде отправляется в тестовом режиме** (имитация): клиенту ничего не уходит, но статусы лидов меняются как при настоящей отправке. В окне письма и в истории клиента это помечено «Testmodus» / «Testversand». Чтобы выключить — переменная `MAIL_DEMO` = `0`; как только будет настроен SMTP, письма пойдут по-настоящему.
- **Каждый push в ветку `main` автоматически обновляет стенд.** Демоданные при этом не перезаписываются.
- «Anrufen» откроет Zoiper только на компьютере, где Zoiper установлен и назначен для `tel:`-ссылок (README → Telefonie Stufe 0).
- Живые статусы на дашборде: Vercel периодически закрывает долгие соединения, индикатор может на секунду показать «verbinde neu …» — это нормально.
- Защита от подбора пароля на Vercel работает в пределах одного экземпляра сервера (на VPS — полностью).
- **Сбросить демоданные:** в Neon (Storage → база → Open in Neon) удалить и создать базу заново (или ветку `main` → Reset), затем **Redeploy**.

## Удалить стенд
Vercel → проект → **Settings → General → Delete Project**; базу — в **Storage** → база → **Settings → Delete**.
