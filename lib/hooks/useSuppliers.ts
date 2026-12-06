import { useQuery } from '@tanstack/react-query';
import { supplierApi, Supplier } from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';

export function useSuppliers(options?: { activeOnly?: boolean }) {
  return useQuery({
    queryKey: queryKeys.suppliers.all,
    queryFn: async () => {
      const result = await supplierApi.getAll();
      if (result.error) {
        throw new Error(result.error.message || 'Gagal memuat data supplier');
      }
      return result.data || [];
    },
    select: (data: Supplier[]) =>
      options?.activeOnly ? data.filter((s) => s.is_active !== false) : data,
    staleTime: 5 * 60 * 1000,
  });
}

