import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Retur Pembelian',
};

export default function ReturnTransactionLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
