import type { Metadata } from 'next';

/** ชื่อแท็บของฝั่ง OPS */
export const metadata: Metadata = { title: 'MenaOPS Service' };

export default function OpsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
