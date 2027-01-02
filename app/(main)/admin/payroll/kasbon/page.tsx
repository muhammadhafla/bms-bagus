import { Suspense } from 'react';
import { HydrationBoundary, QueryClient, dehydrate } from '@tanstack/react-query';
import AdminKasbonClient from './AdminKasbonClient';
import { RoleGuard } from '@/components/role';
import { kasbonApi } from '@/lib/api/payroll';
import { PageLoadingSpinner } from '@/components/ui';
import { createServerSupabaseClient } from '@/lib/supabase-server';

export const metadata = {
  title: 'Persetujuan Kasbon',
};

type Props = {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}

export default async function AdminKasbonPage(props: Props) {
  const queryClient = new QueryClient();
  const supabaseServer = await createServerSupabaseClient();

  const searchParams = await props.searchParams;
  
  const statusFilter = typeof searchParams?.status === 'string' ? searchParams.status : 'pending';
  const page = Number(searchParams?.page) || 1;
  const limit = 20;
  const search = typeof searchParams?.search === 'string' ? searchParams.search : '';
  const startDate = typeof searchParams?.startDate === 'string' ? searchParams.startDate : undefined;
  const endDate = typeof searchParams?.endDate === 'string' ? searchParams.endDate : undefined;
  const sortBy = typeof searchParams?.sortBy === 'string' ? searchParams.sortBy : 'created_at';
  const sortDir = typeof searchParams?.sortDir === 'string' ? searchParams.sortDir : 'desc';

  await queryClient.prefetchQuery({
    queryKey: ['admin_payroll_kasbon', { status: statusFilter, page, search, startDate, endDate, sortBy, sortDir }],
    queryFn: () => kasbonApi.getAll({ 
      status: statusFilter, 
      page, 
      limit, 
      search, 
      startDate, 
      endDate, 
      sortBy, 
      sortDir: sortDir as 'asc' | 'desc' 
    }, supabaseServer),
  });

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <RoleGuard
        mode="page"
        roles={['admin', 'finance']}
        description="Halaman Persetujuan Kasbon hanya dapat diakses oleh Administrator atau Finance."
      >
        <Suspense fallback={<PageLoadingSpinner />}>
          <AdminKasbonClient />
        </Suspense>
      </RoleGuard>
    </HydrationBoundary>
  );
}
