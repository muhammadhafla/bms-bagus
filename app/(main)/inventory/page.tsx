import { Suspense } from 'react';
import { HydrationBoundary, QueryClient, dehydrate } from '@tanstack/react-query';
import InventoryPageClient from './InventoryPageClient';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { PageLoadingSpinner } from '@/components/ui';
import { inventoryApi } from '@/lib/api/inventory';
import { queryKeys } from '@/lib/queryKeys';
import {
  normalizeCategoryKeyNames,
  parseCategorySearchParams,
} from '@/lib/utils/inventoryFilter';

// Metadata and server configuration
export const metadata = {
  title: 'Katalog Produk',
};

type Props = {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}

export default async function InventoryPage(props: Props) {
  const queryClient = new QueryClient();
  const supabaseServer = await createServerSupabaseClient();

  const searchParams = await props.searchParams;
  const page = Number(searchParams?.page) || 1;
  const search = typeof searchParams?.search === 'string' ? searchParams.search : '';
  const { categoryNames, categoryMode } = parseCategorySearchParams(
    searchParams?.kategori,
    searchParams?.kategoriMode,
  );
  const normalizedCategoryNames = normalizeCategoryKeyNames(categoryNames);
  const effectiveCategoryMode = normalizedCategoryNames.length > 0 ? categoryMode : 'include';
  const lowStockOnly = searchParams?.lowStockOnly === 'true';
  const activeStatus = (typeof searchParams?.activeStatus === 'string' ? searchParams.activeStatus : 'all') as 'all' | 'active' | 'discontinued';
  const sortBy = typeof searchParams?.sortBy === 'string' ? searchParams.sortBy : 'nama_barang';
  const sortDir = (typeof searchParams?.sortDir === 'string' ? searchParams.sortDir : 'asc') as 'asc' | 'desc';

  const limitParam = Number(searchParams?.limit);
  const limit = limitParam && limitParam > 0 ? Math.min(100, limitParam) : 25;

  let categoryIds: string[] = [];
  if (normalizedCategoryNames.length === 1) {
    const catResult = await supabaseServer
      .from('kategori')
      .select('id')
      .eq('nama', normalizedCategoryNames[0])
      .maybeSingle();
    if (catResult.data?.id) {
      categoryIds = [catResult.data.id];
    }
  } else if (normalizedCategoryNames.length > 1) {
    const catResult = await supabaseServer
      .from('kategori')
      .select('id')
      .in('nama', normalizedCategoryNames);
    if (catResult.data) {
      categoryIds = catResult.data.map((row) => row.id).filter(Boolean);
    }
  }

  const queryKey = queryKeys.inventory.list({
    page,
    limit,
    search,
    categoryNames: normalizedCategoryNames,
    categoryMode: effectiveCategoryMode,
    lowStockOnly,
    activeStatus,
    sortBy,
    sortDir,
  });

  await queryClient.prefetchQuery({
    queryKey,
    queryFn: () =>
      inventoryApi.getPaginated(
        {
          page,
          limit,
          search,
          categoryIds,
          categoryNames: normalizedCategoryNames,
          categoryMode: effectiveCategoryMode,
          lowStockOnly,
          activeStatus,
          sortBy,
          sortDir,
        },
        supabaseServer,
      ),
  });

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <Suspense fallback={<PageLoadingSpinner />}>
        <InventoryPageClient />
      </Suspense>
    </HydrationBoundary>
  );
}
