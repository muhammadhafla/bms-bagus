import { Suspense } from 'react';
import PosAuthClient from './PosAuthClient';
import { RoleGuard } from '@/components/role';
import { PageLoadingSpinner } from '@/components/ui';

export const metadata = {
  title: 'Otorisasi POS | BMS',
  description: 'Pusat penanganan otorisasi kasir POS',
};

export default function PosAuthPage() {
  return (
    <RoleGuard
      mode="page"
      roles={['admin', 'kepala_cabang', 'kepala_gudang']}
      description="Halaman Otorisasi POS hanya dapat diakses oleh Administrator, Kepala Cabang, atau Kepala Gudang."
    >
      <Suspense fallback={<PageLoadingSpinner />}>
        <PosAuthClient />
      </Suspense>
    </RoleGuard>
  );
}
