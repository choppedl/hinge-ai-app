import type { Metadata } from "next";
import Topbar from "@/components/topbar";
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
        <Topbar />
        <main className="container">{children}</main>
      </body>
    </html>
  );
}
