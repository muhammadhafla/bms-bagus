import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Inquiry Supplier',
};

export default function InquiryLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
