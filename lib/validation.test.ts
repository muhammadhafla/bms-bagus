import { describe, it, expect } from 'vitest';
import {
  inventoryItemSchema,
  inventoryUpdateSchema,
  pembelianItemSchema,
  pembelianSubmitSchema,
  supplierSchema,
  validateInventoryItem,
  validateInventoryUpdate,
  validatePembelianSubmit,
  validateSupplier,
} from './validation';

describe('inventoryItemSchema', () => {
  it('should validate valid inventory item', () => {
    const data = { nama_barang: 'Test Item' };
    const result = inventoryItemSchema.safeParse(data);
    expect(result.success).toBe(true);
  });

  it('should validate with barcode', () => {
    const data = { nama_barang: 'Test Item', barcode: 'ABC123' };
    const result = inventoryItemSchema.safeParse(data);
    expect(result.success).toBe(true);
  });

  it('should validate with kategori', () => {
    const data = { nama_barang: 'Test Item', kategori: 'Electronics' };
    const result = inventoryItemSchema.safeParse(data);
    expect(result.success).toBe(true);
  });

  it('should reject empty nama_barang', () => {
    const data = { nama_barang: '' };
    const result = inventoryItemSchema.safeParse(data);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toContain('nama_barang');
    }
  });

  it('should reject invalid UUID for id_kategori and nama_barang exceeding 255 chars', () => {
    const badCategory = inventoryItemSchema.safeParse({
      nama_barang: 'Item',
      id_kategori: 'not-a-uuid',
    });
    expect(badCategory.success).toBe(false);
    if (!badCategory.success) {
      expect(badCategory.error.issues[0]?.path).toContain('id_kategori');
    }

    const tooLong = inventoryItemSchema.safeParse({
      nama_barang: 'A'.repeat(256),
    });
    expect(tooLong.success).toBe(false);
    if (!tooLong.success) {
      expect(tooLong.error.issues[0]?.path).toContain('nama_barang');
    }
  });
});

describe('inventoryUpdateSchema', () => {
  it('should validate valid update', () => {
    const data = { harga_jual: 100000, diskon: 10, minimum_stock: 5 };
    const result = inventoryUpdateSchema.safeParse(data);
    expect(result.success).toBe(true);
  });

  it('should reject negative harga_jual', () => {
    const data = { harga_jual: -100 };
    const result = inventoryUpdateSchema.safeParse(data);
    expect(result.success).toBe(false);
  });

  it('should reject negative diskon', () => {
    const data = { diskon: -50 };
    const result = inventoryUpdateSchema.safeParse(data);
    expect(result.success).toBe(false);
  });

  it('should reject negative minimum_stock', () => {
    const data = { minimum_stock: -1 };
    const result = inventoryUpdateSchema.safeParse(data);
    expect(result.success).toBe(false);
  });

  it('should reject non-integer minimum_stock', () => {
    const data = { minimum_stock: 1.5 };
    const result = inventoryUpdateSchema.safeParse(data);
    expect(result.success).toBe(false);
  });

  it('should allow diskon in any amount', () => {
    const data = { diskon: 150 };
    const result = inventoryUpdateSchema.safeParse(data);
    expect(result.success).toBe(true);
  });

  it('should allow optional fields', () => {
    const data = {};
    const result = inventoryUpdateSchema.safeParse(data);
    expect(result.success).toBe(true);
  });
});

describe('pembelianItemSchema', () => {
  it('should validate valid purchase item', () => {
    const data = {
      inventory_id: '123',
      barcode: 'ABC123',
      nama_barang: 'Test Item',
      qty: 10,
      harga_beli: 50000,
      diskon: 5000,
      harga_final: 45000,
      subtotal: 450000,
    };
    const result = pembelianItemSchema.safeParse(data);
    expect(result.success).toBe(true);
  });

  it('should reject when both inventory_id and barcode are empty', () => {
    const data = {
      inventory_id: '',
      barcode: '',
      nama_barang: 'Test Item',
      qty: 10,
      harga_beli: 50000,
      diskon: 5000,
      harga_final: 45000,
      subtotal: 450000,
    };
    const result = pembelianItemSchema.safeParse(data);
    expect(result.success).toBe(false);
  });

  it('should reject qty less than 1', () => {
    const data = {
      inventory_id: '123',
      barcode: 'ABC123',
      nama_barang: 'Test Item',
      qty: 0,
      harga_beli: 50000,
      diskon: 5000,
      harga_final: 45000,
      subtotal: 450000,
    };
    const result = pembelianItemSchema.safeParse(data);
    expect(result.success).toBe(false);
  });

  it('should reject negative harga_beli', () => {
    const data = {
      inventory_id: '123',
      barcode: 'ABC123',
      nama_barang: 'Test Item',
      qty: 10,
      harga_beli: -50000,
      diskon: 0,
      harga_final: -50000,
      subtotal: -500000,
    };
    const result = pembelianItemSchema.safeParse(data);
    expect(result.success).toBe(false);
  });

  it('should allow optional diskon', () => {
    const data = {
      inventory_id: '123',
      barcode: 'ABC123',
      nama_barang: 'Test Item',
      qty: 10,
      harga_beli: 50000,
      harga_final: 50000,
      subtotal: 500000,
    };
    const result = pembelianItemSchema.safeParse(data);
    expect(result.success).toBe(true);
  });

  it('should reject inconsistent harga_final compared to harga_beli minus diskon', () => {
    const result = pembelianItemSchema.safeParse({
      inventory_id: '123',
      nama_barang: 'Test Item',
      qty: 2,
      harga_beli: 50000,
      diskon: 5000,
      harga_final: 40000,
      subtotal: 80000,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toContain('harga_final');
    }
  });

  it('should reject inconsistent subtotal compared to qty times harga_final', () => {
    const result = pembelianItemSchema.safeParse({
      inventory_id: '123',
      nama_barang: 'Test Item',
      qty: 3,
      harga_beli: 50000,
      diskon: 0,
      harga_final: 50000,
      subtotal: 100000,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toContain('subtotal');
    }
  });
});

describe('pembelianSubmitSchema', () => {
  it('should validate valid purchase submission', () => {
    const data = {
      supplier_id: '123e4567-e89b-12d3-a456-426614174000',
      tanggal: '2024-01-01',
      items: [
        {
          inventory_id: '123',
          barcode: 'ABC123',
          nama_barang: 'Test Item',
          qty: 10,
          harga_beli: 50000,
          diskon: 5000,
          harga_final: 45000,
          subtotal: 450000,
        },
      ],
      total_supplier: 450000,
    };
    const result = pembelianSubmitSchema.safeParse(data);
    expect(result.success).toBe(true);
  });

  it('should allow null supplier_id', () => {
    const data = {
      supplier_id: null,
      tanggal: '2024-01-01',
      items: [
        {
          inventory_id: '123',
          barcode: 'ABC123',
          nama_barang: 'Test Item',
          qty: 10,
          harga_beli: 50000,
          diskon: 5000,
          harga_final: 45000,
          subtotal: 450000,
        },
      ],
      total_supplier: 450000,
    };
    const result = pembelianSubmitSchema.safeParse(data);
    expect(result.success).toBe(true);
  });

  it('should reject empty items array', () => {
    const data = {
      supplier_id: '123e4567-e89b-12d3-a456-426614174000',
      tanggal: '2024-01-01',
      items: [],
      total_supplier: 0,
    };
    const result = pembelianSubmitSchema.safeParse(data);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toContain('items');
    }
  });

  it('should reject empty tanggal', () => {
    const data = {
      supplier_id: '123e4567-e89b-12d3-a456-426614174000',
      tanggal: '',
      items: [
        {
          inventory_id: '123',
          barcode: 'ABC123',
          nama_barang: 'Test Item',
          qty: 10,
          harga_beli: 50000,
          diskon: 5000,
          harga_final: 45000,
          subtotal: 450000,
        },
      ],
      total_supplier: 450000,
    };
    const result = pembelianSubmitSchema.safeParse(data);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toContain('tanggal');
    }
  });

  it('should reject invalid UUID for supplier_id and gudang_id', () => {
    const validItem = {
      inventory_id: '123',
      nama_barang: 'Test Item',
      qty: 1,
      harga_beli: 10000,
      harga_final: 10000,
      subtotal: 10000,
    };

    const badSupplier = pembelianSubmitSchema.safeParse({
      supplier_id: 'sup-123',
      tanggal: '2024-01-01',
      items: [validItem],
      total_supplier: 10000,
    });
    expect(badSupplier.success).toBe(false);
    if (!badSupplier.success) {
      expect(badSupplier.error.issues[0]?.path).toContain('supplier_id');
    }

    const badGudang = pembelianSubmitSchema.safeParse({
      supplier_id: null,
      gudang_id: 'gudang-1',
      tanggal: '2024-01-01',
      items: [validItem],
      total_supplier: 10000,
    });
    expect(badGudang.success).toBe(false);
    if (!badGudang.success) {
      expect(badGudang.error.issues[0]?.path).toContain('gudang_id');
    }
  });
});

describe('supplierSchema', () => {
  it('should validate valid supplier', () => {
    const data = { nama: 'Supplier ABC' };
    const result = supplierSchema.safeParse(data);
    expect(result.success).toBe(true);
  });

  it('should validate with optional fields', () => {
    const data = {
      nama: 'Supplier ABC',
      alamat: 'Jl. Test',
      kontak: '081234567890',
      telepon: '081234567890',
    };
    const result = supplierSchema.safeParse(data);
    expect(result.success).toBe(true);
  });

  it('should reject empty supplier name', () => {
    const data = { nama: '' };
    const result = supplierSchema.safeParse(data);
    expect(result.success).toBe(false);
  });
});

describe('validateInventoryItem', () => {
  it('should return success for valid data', () => {
    const result = validateInventoryItem({ nama_barang: 'Test' });
    expect(result.success).toBe(true);
  });

  it('should return error for invalid data', () => {
    const result = validateInventoryItem({ nama_barang: '' });
    expect(result.success).toBe(false);
  });
});

describe('validateInventoryUpdate', () => {
  it('should return success for valid data', () => {
    const result = validateInventoryUpdate({ harga_jual: 100000 });
    expect(result.success).toBe(true);
  });
});

describe('validatePembelianSubmit', () => {
  it('should return success for valid data with item and global discount', () => {
    const result = validatePembelianSubmit({
      supplier_id: null,
      tanggal: '2024-01-01',
      items: [
        {
          inventory_id: '123',
          barcode: 'ABC123',
          nama_barang: 'Test',
          qty: 2,
          harga_beli: 100000,
          diskon: 5000,
          diskon_persen: 5,
          harga_final: 95000,
          subtotal: 190000,
        },
      ],
      total_supplier: 180000,
      diskon_nominal: 10000,
      diskon_persen: 0,
    });
    expect(result.success).toBe(true);
  });

  it('should reject when item diskon exceeds harga_beli or percent > 100', () => {
    const overDiskon = validatePembelianSubmit({
      supplier_id: null,
      tanggal: '2024-01-01',
      items: [
        {
          inventory_id: '123',
          nama_barang: 'Test',
          qty: 1,
          harga_beli: 1000,
          diskon: 1500,
          harga_final: 0,
          subtotal: 0,
        },
      ],
      total_supplier: 0,
    });
    expect(overDiskon.success).toBe(false);

    const overPercent = validatePembelianSubmit({
      supplier_id: null,
      tanggal: '2024-01-01',
      items: [
        {
          inventory_id: '123',
          nama_barang: 'Test',
          qty: 1,
          harga_beli: 1000,
          diskon: 0,
          diskon_persen: 120,
          harga_final: 1000,
          subtotal: 1000,
        },
      ],
      total_supplier: 0,
      diskon_persen: 150,
    });
    expect(overPercent.success).toBe(false);
  });
});

describe('validateSupplier', () => {
  it('should return success for valid data', () => {
    const result = validateSupplier({ nama: 'Supplier ABC' });
    expect(result.success).toBe(true);
  });

  it('should allow null kontak and alamat as well as is_active flag', () => {
    const result = validateSupplier({
      nama: '  Supplier ABC  ',
      kontak: null,
      alamat: null,
      is_active: false,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.nama).toBe('Supplier ABC');
      expect(result.data.kontak).toBeNull();
      expect(result.data.alamat).toBeNull();
      expect(result.data.is_active).toBe(false);
    }
  });

  it('should reject empty or whitespace-only nama', () => {
    const result = validateSupplier({ nama: '   ' });
    expect(result.success).toBe(false);
  });
});
