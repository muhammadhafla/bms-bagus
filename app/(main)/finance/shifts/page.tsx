import { Suspense } from 'react';
import { PageLoadingSpinner } from '@/components/ui';
import { ShiftsClient } from './ShiftsClient';

export default function ShiftsPage() {
  return (
    <Suspense fallback={<PageLoadingSpinner message="Memuat riwayat tutup kasir..." />}>
      <ShiftsClient />
    </Suspense>
  );
}
