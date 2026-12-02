import type { Metadata } from 'next';
import { FinanceTheme } from './components/FinanceTheme';

/** ชื่อแท็บ + ไอคอนน้องมีนาสีเขียวของฝั่ง Finance (metadata ของ root layout จะตั้งกลับเป็น MenaIT ถ้าไม่ระบุที่นี่) */
export const metadata: Metadata = {
  title: 'MenaFinance Service',
  icons: {
    icon: [{ url: '/mascot-finance.svg', type: 'image/svg+xml' }, { url: '/mascot-finance/32.png', sizes: '32x32', type: 'image/png' }],
    apple: '/mascot-finance/180.png',
  },
};

/**
 * Group Finance is open to every signed-in user (เปิดใช้งานจริง 21/10/2026).
 * Finance-staff pages (/finance worklist, /finance/[form_id], /finance/payee-accounts) still check
 * user.is_finance / finance permissions themselves and show NoAccess to everyone else.
 */
export default function FinanceLayout({ children }: { children: React.ReactNode }) {
  return <FinanceTheme>{children}</FinanceTheme>;
}
