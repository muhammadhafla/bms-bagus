import { renderHook, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useInventoryTableState } from './useInventoryTableState';
import type {
  InventoryItem,
  ComplimentaryParentRef,
  ComplimentaryRuleItem,
} from '@/types/inventory';

const mockGetByParentId = vi.fn();
const mockGetParentReferences = vi.fn();
const mockSyncForParent = vi.fn();
const mockGetStockByItem = vi.fn();
const mockInventoryUpdate = vi.fn();
const mockKategoriGetByName = vi.fn();
const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();
const mockToastWarning = vi.fn();

vi.mock('sonner', () => ({
  toast: {
    success: (...args: unknown[]) => mockToastSuccess(...args),
    error: (...args: unknown[]) => mockToastError(...args),
    warning: (...args: unknown[]) => mockToastWarning(...args),
  },
}));

vi.mock('react-hotkeys-hook', () => ({
  useHotkeys: vi.fn(),
}));

vi.mock('@/lib/api', () => ({
  inventoryApi: {
    update: (...args: unknown[]) => mockInventoryUpdate(...args),
    snoozeLowStockBulk: vi.fn(),
    checkCanDelete: vi.fn(),
    toggleDiscontinued: vi.fn(),
  },
  kategoriApi: {
    getByName: (...args: unknown[]) => mockKategoriGetByName(...args),
  },
  complimentaryApi: {
    getByParentId: (...args: unknown[]) => mockGetByParentId(...args),
    getParentReferences: (...args: unknown[]) => mockGetParentReferences(...args),
    syncForParent: (...args: unknown[]) => mockSyncForParent(...args),
  },
}));

vi.mock('@/lib/api/warehouse', () => ({
  warehouseStockApi: {
    getStockByItem: (...args: unknown[]) => mockGetStockByItem(...args),
  },
}));

vi.mock('@/lib/auth', () => ({
  useIsAdmin: () => true,
  useAuthStore: (selector: (s: { hasRole: (r: string) => boolean }) => unknown) =>
    selector({ hasRole: () => true }),
}));

vi.mock('@/components/ui', () => ({
  useConfirm: () => vi.fn(),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeItem(overrides: Partial<InventoryItem> = {}): InventoryItem {
  return {
    id: 'item-1',
    nama_barang: 'Mainan Robot',
    kode_barcode: 'RB-001',
    harga_jual: 50000,
    harga_beli_terakhir: 30000,
    stok: 10,
    diskon: 0,
    minimum_stock: 1,
    has_complimentary_items: false,
    complimentary_items: [],
    ...overrides,
  };
}

const sampleRule: ComplimentaryRuleItem = {
  id: 'rule-1',
  parent_inventory_id: 'item-with-bonus',
  child_inventory_id: 'child-1',
  qty: 2,
  is_active: true,
  child: {
    id: 'child-1',
    nama_barang: 'Baterai AA',
    kode_barcode: 'BT-AA',
    harga_jual: 5000,
    stok: 100,
    is_discontinued: false,
  },
};

const sampleParentRef: ComplimentaryParentRef = {
  id: 'pref-1',
  parent_inventory_id: 'parent-1',
  qty: 1,
  is_active: true,
  parent: {
    id: 'parent-1',
    nama_barang: 'Jam Dinding',
    kode_barcode: 'JD-001',
  },
};

describe('useInventoryTableState complimentary loading', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetStockByItem.mockResolvedValue({ data: [], error: null });
    mockGetParentReferences.mockResolvedValue({ data: [], error: null });
    mockGetByParentId.mockResolvedValue({ data: [], error: null });
    mockSyncForParent.mockResolvedValue({ data: { success: true }, error: null });
    mockInventoryUpdate.mockImplementation(async (id: string, data: Record<string, unknown>) => ({
      data: { id, ...data },
      error: null,
    }));
    mockKategoriGetByName.mockResolvedValue({ data: null, error: null });
  });

  it('skips getByParentId and renders immediately when has_complimentary_items is false', async () => {
    const item = makeItem({ id: 'item-plain', has_complimentary_items: false });
    const { result } = renderHook(() =>
      useInventoryTableState({ items: [item], onUpdate: vi.fn() }),
    );

    act(() => {
      result.current.openSlideOver(item);
    });

    expect(result.current.loadingComplimentary).toBe(false);
    expect(result.current.complimentaryItems).toEqual([]);
    expect(mockGetByParentId).not.toHaveBeenCalled();
    expect(mockGetParentReferences).toHaveBeenCalledWith('item-plain');

    await waitFor(() => {
      expect(result.current.isCheckingParentRefs).toBe(false);
    });
  });

  it('pre-populates from item.complimentary_items without calling getByParentId or getParentReferences', async () => {
    const item = makeItem({
      id: 'item-with-bonus',
      has_complimentary_items: true,
      complimentary_items: [sampleRule],
    });
    const { result } = renderHook(() =>
      useInventoryTableState({ items: [item], onUpdate: vi.fn() }),
    );

    act(() => {
      result.current.openSlideOver(item);
    });

    expect(result.current.loadingComplimentary).toBe(false);
    expect(result.current.complimentaryItems).toEqual([
      {
        child_inventory_id: 'child-1',
        qty: 2,
        child: sampleRule.child,
      },
    ]);
    expect(mockGetByParentId).not.toHaveBeenCalled();
    expect(mockGetParentReferences).not.toHaveBeenCalled();

    await waitFor(() => {
      expect(result.current.loadingWarehouseStocks).toBe(false);
    });
  });

  it('falls back to getByParentId when has_complimentary_items is true but complimentary_items is undefined', async () => {
    const d = deferred<{ data: ComplimentaryRuleItem[]; error: null }>();
    mockGetByParentId.mockReturnValueOnce(d.promise);

    const item = makeItem({
      id: 'item-with-bonus',
      has_complimentary_items: true,
      complimentary_items: undefined,
    });
    const { result } = renderHook(() =>
      useInventoryTableState({ items: [item], onUpdate: vi.fn() }),
    );

    act(() => {
      result.current.openSlideOver(item);
    });

    expect(result.current.loadingComplimentary).toBe(true);
    expect(mockGetByParentId).toHaveBeenCalledWith('item-with-bonus');
    expect(mockGetParentReferences).not.toHaveBeenCalled();

    await act(async () => {
      d.resolve({ data: [sampleRule], error: null });
      await d.promise;
    });

    expect(result.current.loadingComplimentary).toBe(false);
    expect(result.current.complimentaryItems).toHaveLength(1);
    expect(result.current.complimentaryItems[0]?.child_inventory_id).toBe('child-1');
  });

  it('ignores stale getParentReferences response when switching items quickly', async () => {
    const refA = deferred<{ data: ComplimentaryParentRef[]; error: null }>();
    const refB = deferred<{ data: ComplimentaryParentRef[]; error: null }>();
    mockGetParentReferences.mockImplementation((id: string) =>
      id === 'item-a' ? refA.promise : refB.promise,
    );

    const itemA = makeItem({ id: 'item-a', has_complimentary_items: false });
    const itemB = makeItem({ id: 'item-b', has_complimentary_items: false });
    const { result } = renderHook(() =>
      useInventoryTableState({ items: [itemA, itemB], onUpdate: vi.fn() }),
    );

    act(() => {
      result.current.openSlideOver(itemA);
    });
    act(() => {
      result.current.openSlideOver(itemB);
    });

    await act(async () => {
      refB.resolve({ data: [], error: null });
      await refB.promise;
    });
    await act(async () => {
      refA.resolve({ data: [sampleParentRef], error: null });
      await refA.promise;
    });

    expect(result.current.selectedItem?.id).toBe('item-b');
    expect(result.current.complimentaryParentRefs).toEqual([]);
  });

  it('awaits pending parent refs check on handleSave and skips syncForParent if item is a child', async () => {
    const pendingRefs = deferred<{ data: ComplimentaryParentRef[]; error: null }>();
    mockGetParentReferences.mockReturnValueOnce(pendingRefs.promise);

    const onUpdate = vi.fn();
    const onRefresh = vi.fn();
    const item = makeItem({ id: 'child-item', has_complimentary_items: false });

    const { result } = renderHook(() =>
      useInventoryTableState({ items: [item], onUpdate, onRefresh }),
    );

    act(() => {
      result.current.openSlideOver(item);
      result.current.setComplimentaryItems([
        {
          child_inventory_id: 'other-child',
          qty: 1,
          child: {
            id: 'other-child',
            nama_barang: 'Kabel USB',
            kode_barcode: 'KB-1',
            harga_jual: 10000,
            stok: 5,
            is_discontinued: false,
          },
        },
      ]);
    });

    let savePromise!: Promise<void>;
    act(() => {
      savePromise = result.current.handleSave();
    });

    await act(async () => {
      pendingRefs.resolve({ data: [sampleParentRef], error: null });
      await savePromise;
    });

    expect(mockInventoryUpdate).toHaveBeenCalledTimes(1);
    expect(mockSyncForParent).not.toHaveBeenCalled();
    expect(mockToastWarning).toHaveBeenCalledTimes(1);
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });
});
