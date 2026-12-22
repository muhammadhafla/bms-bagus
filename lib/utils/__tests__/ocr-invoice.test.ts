import { describe, it, expect } from 'vitest';
import {
  buildConsonantSkeleton,
  buildOcrInvoicePrompt,
  buildPreviousPageContext,
  extractCleanAliasKey,
  extractModelCodes,
  GEMINI_RESPONSE_SCHEMA,
  matchOcrItemsWithCatalog,
  matchOcrSupplier,
  normalizeOcrAlias,
  OCR_MAX_IMAGES,
  OCR_MAX_PROMPT_ALIASES,
  OCR_MAX_TOTAL_BYTES,
  ocrInvoiceResultSchema,
  ocrRequestSchema,
  parseIndonesianNumber,
  validateOcrHighlights,
  validateOcrLineMath,
  validateOcrTotals,
} from '@/lib/utils/ocr-invoice';
import type { InventoryItem } from '@/types/inventory';

function makeItem(overrides: Partial<InventoryItem> & { id: string; nama_barang: string }): InventoryItem {
  return {
    harga_jual: 0,
    stok: 0,
    diskon: 0,
    kode_barcode: 'BC-' + overrides.id,
    harga_beli_terakhir: 0,
    is_discontinued: false,
    ...overrides,
  };
}

describe('ocr-invoice schemas & constants', () => {
  const validBase64 = 'a'.repeat(64);

  it('validates ocrRequestSchema limits (max images & total decoded bytes)', () => {
    const ok = ocrRequestSchema.safeParse({
      mode: 'default',
      images: [{ mimeType: 'image/jpeg', data: validBase64 }],
      supplierNameHint: 'BERLIN',
      itemHints: ['dulux 663b'],
      customNote: 'Stabilo hijau diskon Rp 500/pcs',
    });
    expect(ok.success).toBe(true);

    const tooMany = ocrRequestSchema.safeParse({
      mode: 'default',
      images: Array.from({ length: OCR_MAX_IMAGES + 1 }, () => ({
        mimeType: 'image/jpeg',
        data: validBase64,
      })),
    });
    expect(tooMany.success).toBe(false);

    const withDataUrlPrefix = ocrRequestSchema.safeParse({
      mode: 'default',
      images: [{ mimeType: 'image/jpeg', data: `data:image/jpeg;base64,${validBase64}` }],
    });
    expect(withDataUrlPrefix.success).toBe(false);

    // Base64 encoding inflates by 4/3; create payload exceeding OCR_MAX_TOTAL_BYTES
    const oversizedBase64 = 'A'.repeat(Math.ceil((OCR_MAX_TOTAL_BYTES + 1000) * (4 / 3)));
    const tooLarge = ocrRequestSchema.safeParse({
      mode: 'accurate',
      images: [{ mimeType: 'image/jpeg', data: oversizedBase64 }],
    });
    expect(tooLarge.success).toBe(false);
  });

  it('parses ocrInvoiceResultSchema with nulls and low confidence', () => {
    const parsed = ocrInvoiceResultSchema.safeParse({
      supplier_nama: null,
      nomor_nota: 'INV-001',
      tanggal: null,
      highlighted_qty_total_written: 156,
      highlight_discount_per_unit: 500,
      subtotal_bruto_nota: 6680000,
      diskon_global_mode: 'rp',
      diskon_global_value: 0,
      total_nota: 6602000,
      items: [
        {
          nama_barang: 'Dlx 663 B -3',
          raw_text: 'Dlx 663 B -3',
          page_index: 0,
          qty: null,
          satuan_raw: 'lsn',
          harga_beli: null,
          is_highlighted: true,
          highlight_color: 'hijau',
          diskon_mode: 'rp',
          diskon_value: 500,
          subtotal_nota: null,
          confidence: 'low',
          catatan: 'Angka buram',
        },
      ],
      peringatan: ['Tulisan baris 1 kurang jelas'],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.items[0].confidence).toBe('low');
      expect(parsed.data.items[0].qty).toBeNull();
    }
  });

  it('keeps GEMINI_RESPONSE_SCHEMA free of OpenAPI-unsupported additionalProperties or union types', () => {
    const serialized = JSON.stringify(GEMINI_RESPONSE_SCHEMA);
    expect(serialized).not.toContain('additionalProperties');
    expect(serialized).not.toContain('"type":["');
  });
});

describe('parseIndonesianNumber', () => {
  it('handles Indonesian currency, thousands dots, decimal commas, and short decimals', () => {
    expect(parseIndonesianNumber(19500)).toBe(19500);
    expect(parseIndonesianNumber('Rp 6.602.000')).toBe(6602000);
    expect(parseIndonesianNumber('19.500')).toBe(19500);
    expect(parseIndonesianNumber('1.250,50')).toBe(1250.5);
    expect(parseIndonesianNumber('19,5')).toBe(19.5);
    expect(parseIndonesianNumber('30.5')).toBe(30.5);
    expect(parseIndonesianNumber('78.000')).toBe(78000);
    expect(parseIndonesianNumber('-')).toBeNull();
    expect(parseIndonesianNumber('')).toBeNull();
    expect(parseIndonesianNumber(null)).toBeNull();
  });
});

describe('buildOcrInvoicePrompt', () => {
  it('includes highlight anti-double-count rules, supplier hints, and customNote', () => {
    const prompt = buildOcrInvoicePrompt({
      supplierNameHint: 'BERLIN',
      itemHints: ['dulux 663b', 'Yitai 848 B'],
      customNote: 'Qty stabilo hijau = diskon Rp 500/pcs',
      pageCount: 2,
    });
    expect(prompt).toContain('STABILO');
    expect(prompt).toContain('diskon_global_value: 0');
    expect(prompt).toContain('BERLIN');
    expect(prompt).toContain('dulux 663b');
    expect(prompt).toContain('Yitai 848 B');
    expect(prompt).toContain('Qty stabilo hijau = diskon Rp 500/pcs');
    expect(prompt).toContain('2 foto nota');
  });
});

describe('math & highlight validators (BERLIN A + B scenario)', () => {
  it('validates line math for gross subtotal and net subtotal', () => {
    const okGross = validateOcrLineMath({
      qty: 72,
      harga_beli: 19500,
      diskon_mode: 'rp',
      diskon_value: 500,
      subtotal_nota: 72 * 19500,
    });
    expect(okGross.status).toBe('ok');

    const okNet = validateOcrLineMath({
      qty: 72,
      harga_beli: 19500,
      diskon_mode: 'rp',
      diskon_value: 500,
      subtotal_nota: 72 * 19000,
    });
    expect(okNet.status).toBe('ok');

    const mismatch = validateOcrLineMath({
      qty: 12,
      harga_beli: 10000,
      diskon_mode: 'rp',
      diskon_value: 0,
      subtotal_nota: 60000,
    });
    expect(mismatch.status).toBe('mismatch');
    expect(mismatch.selisih).toBe(-60000);
  });

  it('validates highlight totals: 72 + 84 = 156, 156 * 500 = 78.000', () => {
    const audit = validateOcrHighlights(
      [
        { qty: 72, is_highlighted: true },
        { qty: 84, is_highlighted: true },
        { qty: 20, is_highlighted: false },
      ],
      156,
      500,
    );
    expect(audit.highlightedCount).toBe(2);
    expect(audit.computedHighlightedQty).toBe(156);
    expect(audit.isQtyMatch).toBe(true);
    expect(audit.expectedDiscountTotal).toBe(78000);
  });

  it('validates invoice totals: 6.680.000 - 78.000 = 6.602.000 without double-counting', () => {
    const totals = validateOcrTotals(
      [
        { qty: 72, harga_beli: 30000, diskon_mode: 'rp', diskon_value: 500 },
        { qty: 84, harga_beli: 25000, diskon_mode: 'rp', diskon_value: 500 },
        { qty: 100, harga_beli: 24200, diskon_mode: 'rp', diskon_value: 0 },
      ],
      'rp',
      0,
      6602000,
    );
    expect(totals.subtotalBruto).toBe(6680000);
    expect(totals.totalDiskonItem).toBe(78000);
    expect(totals.diskonGlobalNominal).toBe(0);
    expect(totals.totalSistem).toBe(6602000);
    expect(totals.isMatch).toBe(true);
  });
});

describe('hybrid catalog matcher', () => {
  const catalog: InventoryItem[] = [
    makeItem({ id: '1', nama_barang: 'dulux 663b', harga_beli_terakhir: 19500 }),
    makeItem({ id: '2', nama_barang: 'Yitai 524LC', harga_beli_terakhir: 30500 }),
    makeItem({ id: '3', nama_barang: 'Yitai 848 B', harga_beli_terakhir: 21000 }),
    makeItem({ id: '4', nama_barang: 'Yitai 848 D', harga_beli_terakhir: 17000 }),
    makeItem({
      id: '5',
      nama_barang: 'Sandal Lama 900A',
      harga_beli_terakhir: 15000,
      is_discontinued: true,
    }),
  ];

  it('builds consonant skeletons and extracts model codes cleanly', () => {
    expect(buildConsonantSkeleton('dulux')).toBe('dlx');
    expect(buildConsonantSkeleton('dlx')).toBe('dlx');
    expect(extractModelCodes('Dlx 663 B -3')).toContain('663b');
    expect(extractModelCodes('Yitai 524L-C')).toContain('524lc');
  });

  it('matches "Dlx 663 B -3" to "dulux 663b" as top candidate (non-exact -> Perlu Dicocokkan)', () => {
    const [res] = matchOcrItemsWithCatalog([{ nama_barang: 'Dlx 663 B -3', harga_beli: 19500 }], catalog);
    expect(res.status).toBe('ambiguous');
    expect(res.bestCandidate?.item.nama_barang).toBe('dulux 663b');
    expect(res.bestCandidate?.matchReasons).toEqual(
      expect.arrayContaining(['Kode 663B cocok', 'Singkatan merek mirip', 'Harga cocok']),
    );
  });

  it('matches hyphenated code "524L-C" with "524LC"', () => {
    const [res] = matchOcrItemsWithCatalog([{ nama_barang: 'Yitai 524L-C', harga_beli: 30500 }], catalog);
    expect(res.bestCandidate?.item.nama_barang).toBe('Yitai 524LC');
  });

  it('uses price proximity boost to distinguish 848 B (21.000) vs 848 D (17.000)', () => {
    const [resB] = matchOcrItemsWithCatalog([{ nama_barang: 'Yitai 848', harga_beli: 21000 }], catalog);
    expect(resB.bestCandidate?.item.nama_barang).toBe('Yitai 848 B');

    const [resD] = matchOcrItemsWithCatalog([{ nama_barang: 'Yitai 848', harga_beli: 17000 }], catalog);
    expect(resD.bestCandidate?.item.nama_barang).toBe('Yitai 848 D');
  });

  it('never marks discontinued exact matches as auto-selected exact', () => {
    const [res] = matchOcrItemsWithCatalog(
      [{ nama_barang: 'Sandal Lama 900A', harga_beli: 15000 }],
      catalog,
    );
    expect(res.status).toBe('ambiguous');
    expect(res.bestCandidate?.isDiscontinued).toBe(true);
    expect(res.bestCandidate?.matchReasons).toContain('Discontinued');
  });

  it('returns exact for unique active normalized match', () => {
    const [res] = matchOcrItemsWithCatalog([{ nama_barang: 'dulux 663b', harga_beli: 19500 }], catalog);
    expect(res.status).toBe('exact');
    expect(res.bestCandidate?.item.id).toBe('1');
  });

  it('matches supplier fuzzy names', () => {
    const suppliers = [
      { id: 'sup-1', nama: 'CV BERLIN JAYA' },
      { id: 'sup-2', nama: 'PT SENTOSA' },
    ];
    expect(matchOcrSupplier('berlin jaya', suppliers)?.id).toBe('sup-1');
    expect(matchOcrSupplier('tidak dikenal sama sekali xyz', suppliers)).toBeNull();
  });

  it('normalizes aliases, extracts clean keys without qty/price, and matches active vs discontinued aliases', () => {
    expect(normalizeOcrAlias('  "PPN STD H."  ')).toBe('ppn std h');
    expect(extractCleanAliasKey('Dlx 663B', 'Dlx 663B 12x19.500 = 234.000')).toBe('Dlx 663B');
    expect(extractCleanAliasKey('', 'Dlx 663B 12x19.500 = 234.000')).toBe('Dlx 663B');

    const [activeHit] = matchOcrItemsWithCatalog(
      [{ nama_barang: 'Dlx-X', harga_beli: 19500 }],
      catalog,
      5,
      [{ raw_alias: 'Dlx-X', normalized_alias: 'dlx-x', inventory_id: '1' }],
    );
    expect(activeHit.status).toBe('exact');
    expect(activeHit.bestCandidate?.item.id).toBe('1');
    expect(activeHit.bestCandidate?.matchReasons).toContain('Alias supplier');

    const [discHit] = matchOcrItemsWithCatalog(
      [{ nama_barang: 'SDL LM', harga_beli: 15000 }],
      catalog,
      5,
      [{ raw_alias: 'SDL LM', normalized_alias: 'sdl lm', inventory_id: '5' }],
    );
    expect(discHit.status).toBe('ambiguous');
    expect(discHit.bestCandidate?.isDiscontinued).toBe(true);
    expect(discHit.bestCandidate?.matchReasons).toContain('Alias · Discontinued');
  });

  it('builds compact previous page context and caps prompt supplier aliases', () => {
    const ctx = buildPreviousPageContext(
      [
        { included: true, page_index: 0, nama_barang: 'Dulux 663B', qty: 10, harga_beli: 20000, is_highlighted: true },
        { included: true, page_index: 1, nama_barang: 'Ignored Page 2', qty: 5, harga_beli: 10000, is_highlighted: false },
      ],
      { supplierName: 'BERLIN', nomorNota: 'INV-12', tanggal: '2026-12-22' },
      1,
    );
    expect(ctx).toContain('Jumlah item sebelumnya: 1');
    expect(ctx).toContain('Subtotal sementara: Rp 200.000');
    expect(ctx).toContain('Qty stabilo sebelumnya: 10');
    expect(ctx).not.toContain('Ignored Page 2');

    const manyAliases = Array.from({ length: OCR_MAX_PROMPT_ALIASES + 5 }, (_, i) => ({
      alias: `AL-${i}`,
      targetName: `Item ${i}`,
    }));
    const prompt = buildOcrInvoicePrompt({
      supplierAliases: manyAliases,
      previousContext: ctx,
    });
    expect(prompt).toContain('KAMUS SINGKATAN SUPPLIER');
    expect(prompt).toContain(`AL-${OCR_MAX_PROMPT_ALIASES - 1}`);
    expect(prompt).not.toContain(`AL-${OCR_MAX_PROMPT_ALIASES + 2}`);
    expect(prompt).toContain('KONTEKS HALAMAN SEBELUMNYA');
  });
});
