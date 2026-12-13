import { describe, it, expect, beforeEach } from 'vitest';
import {
  RETURN_DRAFT_STORAGE_KEY,
  parseReturnDraft,
  syncReturnDraftStorage,
  buildAggregatedReturnItems,
} from '../_hooks/useReturnCart';
import {
  computeReturnCreditAllocations,
  getActiveReturnItemQty,
  getRejectedReturnItemQty,
  type AvailableReturnCredit,
} from '@/lib/api/return';

describe('Retur Pembelian flow helpers', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('migrates legacy potong_hutang metode in localStorage draft to potong_nota', () => {
    const raw = JSON.stringify({
      supplier: { id: 'sup-1', nama: 'BERLIN' },
      gudangId: 'g-1',
      metodeKompensasi: 'potong_hutang',
      tanggal: '2026-12-13',
      itemsMap: { 'inv-1': { qty: 3, alasan: 'rusak' } },
    });

    const parsed = parseReturnDraft(raw);
    expect(parsed).not.toBeNull();
    expect(parsed?.metodeKompensasi).toBe('potong_nota');
    expect(parsed?.tanggal).toBe('2026-12-13');
    expect(parsed?.itemsMap?.['inv-1']).toEqual({ qty: 3, alasan: 'rusak' });
    expect(parseReturnDraft('invalid-json')).toBeNull();
  });

  it('does not wipe localStorage draft before hydration or while loading supplier items', () => {
    const existingDraft = JSON.stringify({
      supplier: { id: 'sup-1', nama: 'BERLIN' },
      gudangId: 'g-1',
      itemsMap: { 'inv-1': { qty: 2, alasan: 'rusak' } },
    });
    localStorage.setItem(RETURN_DRAFT_STORAGE_KEY, existingDraft);

    // Not hydrated yet: must keep existingDraft intact
    syncReturnDraftStorage({
      isHydrated: false,
      loadingItems: false,
      selectedSupplier: { id: 'sup-1', nama: 'BERLIN', is_active: true, created_at: null },
      effectiveGudangId: 'g-1',
      tanggal: '2026-12-13',
      metodeKompensasi: 'potong_nota',
      refundReceived: false,
      note: '',
      aggregatedItems: [],
    });
    expect(localStorage.getItem(RETURN_DRAFT_STORAGE_KEY)).toBe(existingDraft);

    // Loading items: must also keep existingDraft intact
    syncReturnDraftStorage({
      isHydrated: true,
      loadingItems: true,
      selectedSupplier: { id: 'sup-1', nama: 'BERLIN', is_active: true, created_at: null },
      effectiveGudangId: 'g-1',
      tanggal: '2026-12-13',
      metodeKompensasi: 'potong_nota',
      refundReceived: false,
      note: '',
      aggregatedItems: [],
    });
    expect(localStorage.getItem(RETURN_DRAFT_STORAGE_KEY)).toBe(existingDraft);
  });

  it('clamps draft qty and counts adjusted items when target warehouse stock is lower', () => {
    const { items, adjustedItemsCount } = buildAggregatedReturnItems(
      [
        {
          pembelian_item_id: 'pi-1',
          pembelian_id: 'p-1',
          inventory_id: 'inv-1',
          nama_barang: 'Jas Hujan',
          barcode: 'BRG-1',
          harga_beli: 20000,
          diskon: 0,
          qty_original: 10,
          qty_returned: 0,
          qty_remaining: 10,
          tanggal_pembelian: '2026-12-01',
          stok_fisik: 2,
        },
      ],
      {
        'inv-1': { qty: 6, alasan: 'rusak' },
        'inv-missing': { qty: 1, alasan: 'expired' },
      },
    );

    expect(items[0].return_qty).toBe(2);
    expect(items[0].max_retur_allowed).toBe(2);
    expect(adjustedItemsCount).toBe(2);
  });

  it('prevents double deduction and computes net payable accurately', () => {
    const credits: AvailableReturnCredit[] = [
      {
        return_id: 'ret-a',
        tanggal: '2026-12-05',
        created_at: '2026-12-05T00:00:00Z',
        gudang_id: 'g-1',
        gudang_nama: 'Pusat',
        nominal_kompensasi: 182500,
        nominal_terpakai: 0,
        sisa_nominal: 182500,
        allocated_in_current: 0,
        note: null,
      },
    ];

    const summary = computeReturnCreditAllocations(credits, ['ret-a'], 1000000);
    expect(summary.totalPotongan).toBe(182500);
    expect(summary.totalBayarBersih).toBe(817500);
  });

  it('calculates remaining active qty & net credit after partial and full supplier rejection', () => {
    const partialItem = {
      qty: 6,
      qty_ditolak_restock: 2,
      qty_ditolak_writeoff: 1,
      harga_beli: 25000,
      diskon: 5000,
      voided_at: null,
    };
    const activeQty = getActiveReturnItemQty(partialItem);
    const rejectedQty = getRejectedReturnItemQty(partialItem);
    expect(rejectedQty).toBe(3);
    expect(activeQty).toBe(3);

    const netUnitPrice = partialItem.harga_beli - partialItem.diskon;
    const remainingActiveNominal = activeQty * netUnitPrice;
    expect(remainingActiveNominal).toBe(60000);

    // Simulasi saldo potong_nota yang sudah terpakai sebagian (Rp 40.000 terpakai, sisa Rp 20.000)
    const sisaCredit = remainingActiveNominal - 40000;
    const rejectedNominal = 2 * netUnitPrice; // Rp 40.000 melebihi sisa saldo Rp 20.000
    expect(rejectedNominal > sisaCredit).toBe(true);

    // Full rejection reduces active qty to 0
    expect(
      getActiveReturnItemQty({
        qty: 6,
        qty_ditolak_restock: 4,
        qty_ditolak_writeoff: 2,
        voided_at: null,
      }),
    ).toBe(0);
  });
});
