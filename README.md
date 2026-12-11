# Hinge AI

Генератор «вопросов-шарниров» (hinge question) Дилана Уильяма: ИИ делает проверочный вопрос, где каждый неверный вариант — конкретная типичная ошибка учеников. Учитель видит не только «кто ошибся», но и «кто и как ошибся».

## Запуск с нуля (5 шагов)

```bash
git clone https://github.com/choppedl/hinge-ai-app.git && cd hinge-ai-app
npm install
# БД: Prisma Postgres через Vercel Marketplace (см. «Деплой»).
# Скопируй переменную DATABASE_URL (postgres://…) из Vercel → Storage в .env
cp .env.example .env         # вписать OPENAI_API_KEY (OpenAI-совместимый API; free-модели OpenRouter троттлятся с IP Vercel)
npx prisma db push           # применить схему к Postgres
npm run dev                  # http://localhost:3000
```

## Полный сценарий

1. `/create` — предмет, класс, тема, понятие + материал урока (файл TXT/PDF/PPTX/DOCX или текст) → «Сгенерировать».
2. ИИ возвращает вопрос с 4 вариантами; каждый неверный подписан типичной ошибкой.
3. `/edit/[id]` — правка вопроса/вариантов/ошибок/сложности; «Сохранить версию» пишет историю.
4. `/results/[sessionId]` — QR-код и ссылка для класса; ученики голосуют на `/live/[sessionId]` без логина.
5. Статистика: распределение ответов, разбор ошибок, рекомендация (идти дальше / объяснить заново / разделить на группы).
6. Экспорт вопроса: PDF и DOCX; персональная ссылка на результаты.

## Безопасность и лимиты

- **Лимит LLM**: 20 генераций/сутки на пользователя (счётчик в БД, ответ 429 с понятным сообщением).
- **Изоляция данных**: сессии доступны только по полному session ID (uuid v4); публичного списка/поиска сессий нет; ключ LLM — только в `.env`, не в репозитории.

## Стек

Next.js 15 (App Router, TS) · Prisma + PostgreSQL (Prisma Postgres на Vercel) · LLM через OpenAI-совместимый API (замена базового URL → GigaChat) · парсеры: pdf-parse, mammoth (DOCX), JSZip (PPTX) · экспорт: pdfmake (PDF), docx · QR: qrcode.

## Деплой

1. Vercel: импортировать репозиторий, задать `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL`.
2. БД: Vercel → **Storage → Prisma Postgres → Add (Free)** — переменная `DATABASE_URL` добавится в окружения автоматически.
3. Один раз применить схему: скопировать `DATABASE_URL` локально в `.env` и выполнить `npx prisma db push`.
