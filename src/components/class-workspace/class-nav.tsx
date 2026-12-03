"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

interface ClassNavProps {
  classId: string;
}

export function ClassNav({ classId }: ClassNavProps) {
  const pathname = usePathname();

  const items = [
    { href: `/turmas/${classId}`, label: "Diagnóstico", exact: true },
    { href: `/turmas/${classId}/lacunas`, label: "Dificuldades da Turma", exact: false },
    { href: `/turmas/${classId}/roadmap`, label: "Plano de Aulas", exact: false },
    { href: `/turmas/${classId}/avaliacoes`, label: "Avaliações", exact: false },
    { href: `/turmas/${classId}/configuracoes`, label: "Configurações", exact: false },
  ];

  return (
    <nav
      aria-label="Seções da turma"
      className="-mb-px flex items-center gap-6 overflow-x-auto"
    >
      {items.map((item) => {
        const active = item.exact
          ? pathname === item.href
          : pathname.startsWith(item.href);

        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className="ps-nav-tab shrink-0 pb-3 text-sm text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)]"
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
