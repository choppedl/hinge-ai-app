import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Hinge AI — вопросы-шарниры за 2 минуты",
  description:
    "Генератор «вопросов-шарниров» Дилана Уильяма: вопрос с дистракторами = типичные ошибки учеников.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>
        <header className="topbar">
          <a href="/" className="brand">Hinge&nbsp;AI</a>
          <nav>
            <a href="/create">Создать</a>
            <a href="/about">О проекте</a>
          </nav>
        </header>
        <main className="container">{children}</main>
      </body>
    </html>
  );
}
