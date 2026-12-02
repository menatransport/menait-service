'use client';

import { usePathname } from 'next/navigation';

/**
 * ธีม: Finance ทั้งฝั่งเป็นเขียว (ผู้ใช้สั่ง 2/12/2026) — Advance = teal (.theme-advance),
 * เงินสดย่อย = เขียวเข้ม (.theme-petty ใน app/finance/petty/layout.tsx) ให้ผู้ใช้แยกสองระบบออก
 */
export function FinanceTheme({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname === '/finance/petty' || pathname?.startsWith('/finance/petty/')) return children;
  return <div className="theme-advance contents">{children}</div>;
}
