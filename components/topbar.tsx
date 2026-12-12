"use client";

import { usePathname } from "next/navigation";

// На ученических экранах /live/* — только бренд: случайный тап по «Создать» уводит из теста.
export default function Topbar() {
  const pathname = usePathname() ?? "";
  const student = pathname.startsWith("/live/");

  return (
    <header className="topbar">
      <a href="/" className="brand">Hinge&nbsp;AI</a>
      {!student && (
        <nav>
          <a href="/create">Создать</a>
          <a href="/about">О проекте</a>
        </nav>
      )}
    </header>
  );
}
