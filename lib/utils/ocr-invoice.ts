import Fuse from 'fuse.js';
import { z } from 'zod';
import {
  calculateGlobalDiscount,
  calculateItemDiscount,
  type DiscountMode,
} from '@/lib/utils/pembelian-discount';
import type { InventoryItem } from '@/types/inventory';

// ─── Constants ───────────────────────────────────────────────────────────────

export const OCR_MAX_IMAGES = 4;
export const OCR_MAX_TOTAL_BYTES = 3_200_000;
export const OCR_MATH_TOLERANCE_RP = 100;
export const OCR_MAX_ITEM_HINTS = 120;
export const OCR_MAX_PROMPT_ALIASES = 20;
export const OCR_MAX_PREVIOUS_CONTEXT_CHARS = 1000;
export const OCR_DEFAULT_MODEL = 'gemini-helium';
export const OCR_ACCURATE_MODEL = 'gemini-4-carbon';
export const OCR_SUPPORTED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

export type OcrMode = 'default' | 'accurate';
export type OcrSupportedMimeType = (typeof OCR_SUPPORTED_MIME_TYPES)[number];
export type OcrConfidence = 'high' | 'medium' | 'low';
export type OcrMatchStatus = 'exact' | 'ambiguous' | 'unmatched';

// ─── Base64 Size Helper (Zero DOM / Node-safe) ───────────────────────────────

export function estimateBase64DecodedBytes(base64: string): number {
  const clean = base64.replace(/\s+/g, '');
  if (!clean) return 0;
  let padding = 0;
  if (clean.endsWith('==')) padding = 2;
  else if (clean.endsWith('=')) padding = 1;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

// ─── Zod Schemas ─────────────────────────────────────────────────────────────

export const ocrImagePayloadSchema = z.object({
  mimeType: z.enum(OCR_SUPPORTED_MIME_TYPES),
  data: z
    .string()
    .trim()
    .min(16, 'Data gambar tidak valid')
    .refine(
      (val) => !val.startsWith('data:'),
      'Kirim data base64 murni tanpa prefix data URL',
    ),
});

export const ocrRequestSchema = z
  .object({
    mode: z.enum(['default', 'accurate']).default('default'),
    images: z
      .array(ocrImagePayloadSchema)
      .min(1, 'Minimal 1 foto nota diperlukan')
      .max(OCR_MAX_IMAGES, `Maksimal ${OCR_MAX_IMAGES} foto nota sekaligus`),
    supplierNameHint: z.string().trim().max(200).optional(),
    itemHints: z.array(z.string().trim().min(1).max(200)).max(OCR_MAX_ITEM_HINTS).optional(),
    customNote: z.string().trim().max(500).optional(),
    previousContext: z.string().trim().max(OCR_MAX_PREVIOUS_CONTEXT_CHARS).optional(),
    supplierAliases: z
      .array(
        z.object({
          alias: z.string().trim().min(2).max(200),
          targetName: z.string().trim().min(1).max(200),
        }),
      )
      .max(OCR_MAX_PROMPT_ALIASES)
      .optional(),
  })
  .superRefine((val, ctx) => {
    const totalBytes = val.images.reduce((sum, img) => sum + estimateBase64DecodedBytes(img.data), 0);
    if (totalBytes > OCR_MAX_TOTAL_BYTES) {
      ctx.addIssue({
        code: 'custom',
        path: ['images'],
        message: `Total ukuran foto melebihi batas ${(OCR_MAX_TOTAL_BYTES / 1_000_000).toFixed(1)} MB. Kurangi jumlah foto atau gunakan resolusi lebih kecil.`,
      });
    }
  });

export type OcrRequestPayload = z.infer<typeof ocrRequestSchema>;

export const ocrExtractedItemSchema = z.object({
  nama_barang: z.string().trim().min(1, 'Nama barang kosong'),
  raw_text: z.string().default(''),
  page_index: z.number().int().min(0).default(0),
  qty: z.number().finite().nonnegative().nullable().default(null),
  satuan_raw: z.string().trim().nullable().default(null),
  harga_beli: z.number().finite().nonnegative().nullable().default(null),
  is_highlighted: z.boolean().default(false),
  highlight_color: z.string().trim().nullable().default(null),
  diskon_mode: z.enum(['rp', 'persen']).default('rp'),
  diskon_value: z.number().finite().nonnegative().default(0),
  subtotal_nota: z.number().finite().nonnegative().nullable().default(null),
  confidence: z.enum(['high', 'medium', 'low']).default('medium'),
  catatan: z.string().trim().nullable().default(null),
});

export type OcrExtractedItem = z.infer<typeof ocrExtractedItemSchema>;

export const ocrInvoiceResultSchema = z.object({
  supplier_nama: z.string().trim().nullable().default(null),
  nomor_nota: z.string().trim().nullable().default(null),
  tanggal: z.string().trim().nullable().default(null),
  highlighted_qty_total_written: z.number().finite().nonnegative().nullable().default(null),
  highlight_discount_per_unit: z.number().finite().nonnegative().nullable().default(null),
  subtotal_bruto_nota: z.number().finite().nonnegative().nullable().default(null),
  diskon_global_mode: z.enum(['rp', 'persen']).default('rp'),
  diskon_global_value: z.number().finite().nonnegative().default(0),
  total_nota: z.number().finite().nonnegative().nullable().default(null),
  items: z.array(ocrExtractedItemSchema).default([]),
  peringatan: z.array(z.string()).default([]),
});

export type OcrInvoiceResult = z.infer<typeof ocrInvoiceResultSchema>;

// ─── Gemini OpenAPI 3.0 responseSchema (NO additionalProperties / union types) ─

export const GEMINI_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    supplier_nama: { type: 'STRING', nullable: true },
    nomor_nota: { type: 'STRING', nullable: true },
    tanggal: {
      type: 'STRING',
      nullable: true,
      description: 'Format YYYY-MM-DD jika terbaca, selainnya null',
    },
    highlighted_qty_total_written: {
      type: 'NUMBER',
      nullable: true,
      description: 'Total qty bertanda stabilo/highlight yang tertulis di rekap bawah nota (mis. 72+84=156)',
    },
    highlight_discount_per_unit: {
      type: 'NUMBER',
      nullable: true,
      description: 'Nominal diskon per unit untuk item bertanda stabilo jika tertulis (mis. 500)',
    },
    subtotal_bruto_nota: { type: 'NUMBER', nullable: true },
    diskon_global_mode: { type: 'STRING', enum: ['rp', 'persen'] },
    diskon_global_value: { type: 'NUMBER' },
    total_nota: { type: 'NUMBER', nullable: true },
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          nama_barang: { type: 'STRING' },
          raw_text: { type: 'STRING' },
          page_index: { type: 'NUMBER' },
          qty: { type: 'NUMBER', nullable: true },
          satuan_raw: { type: 'STRING', nullable: true },
          harga_beli: { type: 'NUMBER', nullable: true },
          is_highlighted: { type: 'BOOLEAN' },
          highlight_color: { type: 'STRING', nullable: true },
          diskon_mode: { type: 'STRING', enum: ['rp', 'persen'] },
          diskon_value: { type: 'NUMBER' },
          subtotal_nota: { type: 'NUMBER', nullable: true },
          confidence: { type: 'STRING', enum: ['high', 'medium', 'low'] },
          catatan: { type: 'STRING', nullable: true },
        },
        required: [
          'nama_barang',
          'qty',
          'harga_beli',
          'is_highlighted',
          'subtotal_nota',
          'confidence',
        ],
      },
    },
    peringatan: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
  },
  required: [
    'supplier_nama',
    'nomor_nota',
    'tanggal',
    'subtotal_bruto_nota',
    'total_nota',
    'items',
  ],
} as const;

// ─── Indonesian Number Parsing ───────────────────────────────────────────────

/**
 * Parse angka format Indonesia (mis. "Rp 6.602.000", "19.500", "1.250,50", "30.5").
 * Mengembalikan null bila input kosong/tidak valid.
 */
export function parseIndonesianNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value !== 'string') return null;

  let cleaned = value
    .trim()
    .replace(/rp\.?/gi, '')
    .replace(/\s+/g, '')
    .replace(/[^0-9.,-]/g, '');

  if (!cleaned || cleaned === '-' || cleaned === '.' || cleaned === ',') {
    return null;
  }

  const hasDot = cleaned.includes('.');
  const hasComma = cleaned.includes(',');

  if (hasDot && hasComma) {
    // Format ditentukan oleh pemisah terakhir
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      // Indonesia: 1.250,50
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      // US: 1,250.50
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (hasComma) {
    const parts = cleaned.split(',');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
      // Pemisah ribuan koma: 1,000,000 atau 19,500
      cleaned = cleaned.replace(/,/g, '');
    } else {
      // Desimal koma: 19,5
      cleaned = cleaned.replace(',', '.');
    }
  } else if (hasDot) {
    const parts = cleaned.split('.');
    if (parts.length > 2) {
      // Multiple dot = pemisah ribuan: 6.602.000
      cleaned = cleaned.replace(/\./g, '');
    } else if (parts.length === 2 && parts[1].length === 3) {
      // Single dot dengan tepat 3 digit di belakang = ribuan: 19.500 -> 19500
      cleaned = cleaned.replace(/\./g, '');
    }
    // Single dot dengan 1-2 digit (mis. "30.5", "19.5") tetap desimal
  }

  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

// ─── Prompt Builder ──────────────────────────────────────────────────────────

export interface OcrPromptAliasHint {
  alias: string;
  targetName: string;
}

export interface BuildOcrPromptOptions {
  supplierNameHint?: string;
  itemHints?: string[];
  customNote?: string;
  pageCount?: number;
  previousContext?: string;
  supplierAliases?: OcrPromptAliasHint[];
}

export function buildOcrInvoicePrompt(options: BuildOcrPromptOptions = {}): string {
  const {
    supplierNameHint,
    itemHints = [],
    customNote,
    pageCount = 1,
    previousContext,
    supplierAliases = [],
  } = options;
  const trimmedHints = itemHints
    .map((h) => h.trim())
    .filter(Boolean)
    .slice(0, OCR_MAX_ITEM_HINTS);
  const trimmedAliases = supplierAliases
    .filter((a) => a.alias.trim().length >= 2 && a.targetName.trim().length > 0)
    .slice(0, OCR_MAX_PROMPT_ALIASES);

  const sections: string[] = [
    'Anda adalah asisten OCR ahli membaca nota pembelian / faktur tulisan tangan Indonesia (cursive, karbon, bon pasar, singkatan merek, coretan koreksi, dan tanda stabilo warna).',
    'Tugas Anda: ekstrak seluruh data nota menjadi JSON sesuai schema yang diberikan.',
    '',
    'ATURAN WAJIB EKSTRAKSI:',
    '1. STABILO / HIGHLIGHT WARNA & ANTI DOUBLE-COUNT DISKON:',
    '   - Periksa warna stabilo/highlighter (mis. hijau, kuning, oranye, merah muda) pada kolom Qty / Banyaknya atau baris barang.',
    '   - Tandai `is_highlighted: true` dan isi `highlight_color` (mis. "hijau", "kuning") jika baris atau qty diberi stabilo.',
    '   - Jika di bagian bawah/samping nota terdapat rekap potongan dari qty stabilo (contoh: "72 + 84 = 156", "156 x 500 = 78.000"), isi `highlighted_qty_total_written` (mis. 156) dan `highlight_discount_per_unit` (mis. 500).',
    '   - Distribusikan diskon stabilo tersebut KE PER ITEM bertanda stabilo (`diskon_mode: "rp"`, `diskon_value: <nominal per unit>`). JANGAN masukkan ulang potongan stabilo tersebut ke `diskon_global_value` (biarkan `diskon_global_value: 0` agar tidak double-count).',
    '   - Jika ada diskon global faktur terpisah yang bukan dari stabilo, baru isi `diskon_global_mode` dan `diskon_global_value`.',
    '2. NORMALISASI HARGA RIBUAN:',
    '   - Banyak nota pasar menulis harga dalam ribuan (contoh: "19.5" artinya 19500, "30.5" artinya 30500, "21" artinya 21000).',
    '   - Verifikasi dengan kolom Jumlah/Subtotal: jika `subtotal_nota ≈ qty × harga × 1000`, normalkan `harga_beli` menjadi `harga × 1000`.',
    '3. HARGA KOSONG DENGAN QTY = 1:',
    '   - Jika kolom harga satuan kosong tetapi kolom `qty` adalah 1 dan kolom Jumlah/Subtotal ada nilainya, isi `harga_beli` = `subtotal_nota`.',
    '4. CORETAN KOREKSI:',
    '   - Jika ada angka dicoret lalu ditulis ulang (mis. "12" dicoret diganti "6"), prioritaskan angka koreksi yang paling cocok dengan `subtotal_nota` dan catat di `catatan`.',
    '5. PEWARISAN MEREK / DITTO ("):',
    '   - Jika baris menggunakan tanda ditto (`"`, `,,`, `s/d`) atau menghilangkan nama merek yang jelas diulang dari baris tepat di atasnya, warisi merek/prefix dari baris atas ke `nama_barang`, namun tetap simpan tulisan asli baris tersebut di `raw_text`.',
    '6. SATUAN ASLI NOTA:',
    '   - Simpan satuan yang tertulis (mis. "dus", "lsn", "pak", "kodi", "pcs", "psg") di `satuan_raw`. Jangan mengonversi qty otomatis — laporkan qty apa adanya.',
    '7. TANGGAL & HEADER:',
    '   - Format `tanggal` ke `YYYY-MM-DD` jika terbaca jelas, atau `null`.',
    '   - Simpan `nomor_nota`, `supplier_nama`, `subtotal_bruto_nota`, dan `total_nota` (total akhir setelah diskon) sebagai angka rupiah penuh.',
    '8. MULTI-HALAMAN & ANTI-HALUSINASI:',
    `   - Terdapat ${pageCount} foto nota berurutan (index 0 sampai ${Math.max(0, pageCount - 1)}). Isi \`page_index\` sesuai asal foto setiap baris. JANGAN menggabungkan item berbeda halaman dan JANGAN menduplikasi baris yang overlap.`,
    '   - Jika tulisan sangat buram/ragu, JANGAN mengarang angka: set nilai ke `null`, set `confidence: "low"`, dan tuliskan alasan di `catatan` atau `peringatan`.',
  ];

  if (supplierNameHint) {
    sections.push('', `PETUNJUK SUPPLIER TERPILIH: "${supplierNameHint}"`);
  }

  if (trimmedHints.length > 0) {
    sections.push(
      '',
      'REFERENSI NAMA BARANG DARI RIWAYAT SUPPLIER (gunakan HANYA sebagai petunjuk membaca tulisan sambung/singkatan, jangan menambah barang yang tidak ada di foto):',
      trimmedHints.map((h) => `- ${h}`).join('\n'),
    );
  }

  if (trimmedAliases.length > 0) {
    sections.push(
      '',
      'KAMUS SINGKATAN SUPPLIER (gunakan untuk mengenali singkatan merek/produk di foto ini):',
      trimmedAliases.map((a) => `- "${a.alias.trim()}" => "${a.targetName.trim()}"`).join('\n'),
    );
  }

  if (customNote) {
    sections.push('', `ATURAN KHUSUS NOTA DARI PENGGUNA:\n${customNote}`);
  }

  if (previousContext?.trim()) {
    sections.push('', previousContext.trim().slice(0, OCR_MAX_PREVIOUS_CONTEXT_CHARS));
  }

  return sections.join('\n');
}

// ─── Alias Normalization & Previous Page Context Helpers ─────────────────────

export interface SupplierOcrAliasRule {
  raw_alias: string;
  normalized_alias: string;
  inventory_id: string;
  usage_count?: number;
}

/** Normalisasi singkatan nota untuk lookup exact alias (case-insensitive, tanpa tanda baca pinggir). */
export function normalizeOcrAlias(text: string): string {
  return text
    .toLowerCase()
    .replace(/['"`“”‘’]/g, '')
    .replace(/^[\s.,;:/\\()\-–—[\]]+|[\s.,;:/\\()\-–—[\]]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Ambil kunci alias bersih: prioritaskan `nama_barang` hasil ekstraksi AI (tanpa qty/harga).
 * Fallback ke `raw_text` yang dibersihkan dari pola qty×harga di akhir baris.
 */
export function extractCleanAliasKey(
  namaBarang?: string | null,
  rawText?: string | null,
): string {
  const cleanName = (namaBarang ?? '').replace(/\s+/g, ' ').trim();
  if (cleanName.length >= 2) {
    return cleanName.slice(0, 200);
  }
  const strippedRaw = (rawText ?? '')
    .replace(/\s+\d+(?:[.,]\d+)?\s*[x×*]\s*[\d.,]+(?:\s*=\s*[\d.,]+)?\s*$/i, '')
    .replace(/\s+Rp\.?\s*[\d.,]+\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return strippedRaw.slice(0, 200);
}

export interface PreviousContextRowLike {
  included: boolean;
  page_index: number;
  nama_barang: string;
  qty: number;
  harga_beli: number;
  is_highlighted: boolean;
}

export interface PreviousContextHeaderLike {
  supplierName?: string | null;
  nomorNota?: string | null;
  tanggal?: string | null;
}

/**
 * Bangun ringkasan teks kompak (~80–150 token) dari halaman yang sudah terbaca
 * agar Mode Append / Scan Ulang Hal. X tetap akurat tanpa mengirim ulang gambar.
 */
export function buildPreviousPageContext(
  rows: PreviousContextRowLike[],
  header: PreviousContextHeaderLike,
  excludedPageIndex?: number,
): string | undefined {
  const relevant = rows.filter(
    (r) => r.included && (excludedPageIndex === undefined || r.page_index !== excludedPageIndex),
  );
  if (relevant.length === 0 && !header.supplierName && !header.nomorNota && !header.tanggal) {
    return undefined;
  }

  const subtotal = Math.round(
    relevant.reduce((sum, r) => sum + (Number(r.qty) || 0) * (Number(r.harga_beli) || 0), 0),
  );
  const highlightedQty = relevant
    .filter((r) => r.is_highlighted)
    .reduce((sum, r) => sum + (Number(r.qty) || 0), 0);
  const lastTwo = relevant
    .slice(-2)
    .map((r) => `"${r.nama_barang.slice(0, 45)} (${r.qty}x${Math.round(r.harga_beli)})"`)
    .join(', ');

  const metaParts: string[] = [];
  if (header.supplierName?.trim()) metaParts.push(`Supplier: "${header.supplierName.trim()}"`);
  if (header.nomorNota?.trim()) metaParts.push(`No: "${header.nomorNota.trim()}"`);
  if (header.tanggal?.trim()) metaParts.push(`Tgl: "${header.tanggal.trim()}"`);

  const lines = ['KONTEKS HALAMAN SEBELUMNYA (SUDAH TERBACA — JANGAN ULANGI BARIS INI):'];
  if (metaParts.length > 0) {
    lines.push(`- ${metaParts.join(' | ')}`);
  }
  lines.push(
    `- Jumlah item sebelumnya: ${relevant.length} | Subtotal sementara: Rp ${subtotal.toLocaleString('id-ID')} | Qty stabilo sebelumnya: ${highlightedQty}`,
  );
  if (lastTwo) {
    lines.push(`- 2 baris terakhir: ${lastTwo}`);
  }
  lines.push(
    '- Instruksi: Jangan masukkan baris "Jumlah Dipindahkan / Subtotal Bawaan". Baca hanya baris baru pada foto ini. Jika ada Total Akhir / Diskon Global kumulatif, tetap isi field header.',
  );

  return lines.join('\n').slice(0, OCR_MAX_PREVIOUS_CONTEXT_CHARS);
}

// ─── Math & Audit Validators ─────────────────────────────────────────────────

export interface LineMathValidation {
  status: 'ok' | 'mismatch' | 'incomplete';
  expectedSubtotal: number | null;
  selisih: number;
}

export function validateOcrLineMath(
  item: Pick<OcrExtractedItem, 'qty' | 'harga_beli' | 'diskon_mode' | 'diskon_value' | 'subtotal_nota'>,
  toleranceRp = OCR_MATH_TOLERANCE_RP,
): LineMathValidation {
  if (
    item.qty === null ||
    item.harga_beli === null ||
    !Number.isFinite(item.qty) ||
    !Number.isFinite(item.harga_beli)
  ) {
    return { status: 'incomplete', expectedSubtotal: null, selisih: 0 };
  }

  const grossSubtotal = Math.round(item.qty * item.harga_beli);
  const netCalc = calculateItemDiscount(
    item.harga_beli,
    item.diskon_mode,
    item.diskon_value || 0,
  );
  const netSubtotal = Math.round(item.qty * netCalc.hargaFinal);

  if (item.subtotal_nota === null || !Number.isFinite(item.subtotal_nota)) {
    return { status: 'incomplete', expectedSubtotal: grossSubtotal, selisih: 0 };
  }

  // Pada nota pasar (mis. BERLIN), kolom Jumlah per baris adalah subtotal bruto (qty × harga),
  // sedangkan di nota lain bisa sudah neto setelah diskon baris. Cocokkan salah satunya.
  const diffGross = item.subtotal_nota - grossSubtotal;
  const diffNet = item.subtotal_nota - netSubtotal;
  const bestDiff = Math.abs(diffGross) <= Math.abs(diffNet) ? diffGross : diffNet;

  return {
    status: Math.abs(bestDiff) <= toleranceRp ? 'ok' : 'mismatch',
    expectedSubtotal: grossSubtotal,
    selisih: bestDiff,
  };
}

export interface HighlightAuditResult {
  highlightedCount: number;
  computedHighlightedQty: number;
  writtenQtyTotal: number | null;
  isQtyMatch: boolean | null;
  expectedDiscountTotal: number | null;
}

export function validateOcrHighlights(
  items: Array<Pick<OcrExtractedItem, 'qty' | 'is_highlighted'>>,
  writtenQtyTotal: number | null,
  discountPerUnit: number | null,
): HighlightAuditResult {
  let highlightedCount = 0;
  let computedHighlightedQty = 0;

  for (const item of items) {
    if (item.is_highlighted) {
      highlightedCount += 1;
      if (item.qty !== null && Number.isFinite(item.qty)) {
        computedHighlightedQty += item.qty;
      }
    }
  }

  const isQtyMatch =
    writtenQtyTotal !== null && Number.isFinite(writtenQtyTotal)
      ? Math.abs(computedHighlightedQty - writtenQtyTotal) < 0.001
      : null;

  const expectedDiscountTotal =
    discountPerUnit !== null && Number.isFinite(discountPerUnit) && discountPerUnit > 0
      ? Math.round(computedHighlightedQty * discountPerUnit)
      : null;

  return {
    highlightedCount,
    computedHighlightedQty,
    writtenQtyTotal,
    isQtyMatch,
    expectedDiscountTotal,
  };
}

export interface TotalsValidationResult {
  subtotalBruto: number;
  totalDiskonItem: number;
  subtotalSetelahDiskonItem: number;
  diskonGlobalNominal: number;
  totalSistem: number;
  totalNota: number | null;
  selisih: number;
  isMatch: boolean | null;
}

export function validateOcrTotals(
  items: Array<Pick<OcrExtractedItem, 'qty' | 'harga_beli' | 'diskon_mode' | 'diskon_value'>>,
  diskonGlobalMode: DiscountMode,
  diskonGlobalValue: number,
  totalNota: number | null,
  toleranceRp = OCR_MATH_TOLERANCE_RP,
): TotalsValidationResult {
  let subtotalBruto = 0;
  let totalDiskonItem = 0;

  for (const item of items) {
    const qty = item.qty !== null && Number.isFinite(item.qty) ? Math.max(0, item.qty) : 0;
    const harga =
      item.harga_beli !== null && Number.isFinite(item.harga_beli)
        ? Math.max(0, item.harga_beli)
        : 0;
    const lineGross = Math.round(qty * harga);
    const calc = calculateItemDiscount(harga, item.diskon_mode, item.diskon_value || 0);
    const lineDiscount = Math.round(qty * calc.diskonNominal);

    subtotalBruto += lineGross;
    totalDiskonItem += lineDiscount;
  }

  const subtotalSetelahDiskonItem = Math.max(0, subtotalBruto - totalDiskonItem);
  const globalCalc = calculateGlobalDiscount(
    subtotalSetelahDiskonItem,
    diskonGlobalMode,
    diskonGlobalValue || 0,
  );
  const totalSistem = globalCalc.totalSistem;

  if (totalNota === null || !Number.isFinite(totalNota)) {
    return {
      subtotalBruto,
      totalDiskonItem,
      subtotalSetelahDiskonItem,
      diskonGlobalNominal: globalCalc.diskonNominal,
      totalSistem,
      totalNota: null,
      selisih: 0,
      isMatch: null,
    };
  }

  const selisih = totalNota - totalSistem;
  return {
    subtotalBruto,
    totalDiskonItem,
    subtotalSetelahDiskonItem,
    diskonGlobalNominal: globalCalc.diskonNominal,
    totalSistem,
    totalNota,
    selisih,
    isMatch: Math.abs(selisih) <= toleranceRp,
  };
}

// ─── Hybrid Catalog Matching (Brand Skeleton + Model Code + Fuse + Price) ────

export function normalizeMatchText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function foldVisualChars(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/0/g, 'o')
    .replace(/[1l]/g, 'i')
    .replace(/5/g, 's')
    .replace(/8/g, 'b')
    .replace(/6/g, 'g')
    .replace(/2/g, 'z');
}

function normalizeCompactAlnum(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Consonant skeleton: pertahankan huruf pertama tiap kata lalu hapus vokal (a,e,i,o,u).
 * Contoh: "dulux" -> "dlx", "dlx" -> "dlx".
 */
export function buildConsonantSkeleton(word: string): string {
  const clean = word.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (clean.length <= 1) return clean;
  return clean[0] + clean.slice(1).replace(/[aeiou]/g, '');
}

export function isOrderedSubsequence(shortStr: string, longStr: string): boolean {
  if (!shortStr || !longStr || shortStr.length > longStr.length) return false;
  let i = 0;
  let j = 0;
  while (i < shortStr.length && j < longStr.length) {
    if (shortStr[i] === longStr[j]) i += 1;
    j += 1;
  }
  return i === shortStr.length;
}

/**
 * Ekstrak token kode model (mengandung angka), mis:
 * "Dlx 663 B -3" -> ["663b"] (gabungkan huruf varian 1-2 karakter tepat setelah angka)
 * "Yitai 524L-C" -> ["524lc"]
 * "848 B" -> ["848b"]
 */
export function extractModelCodes(text: string): string[] {
  // Hapus suffix ukuran nota seperti " -3", " - 5" di akhir string hanya jika tidak menempel ke huruf
  const stripped = text.toLowerCase().replace(/\s+-\s*\d{1,2}\s*$/g, ' ');
  // Gabungkan pola seperti "524l-c" -> "524lc"
  const joinedHyphen = stripped.replace(/(\d[a-z0-9]*)-([a-z0-9]+)/gi, '$1$2');
  const rawTokens = joinedHyphen.split(/[^a-z0-9]+/).filter(Boolean);

  const codes: string[] = [];
  for (let i = 0; i < rawTokens.length; i += 1) {
    const token = rawTokens[i];
    if (/\d/.test(token)) {
      const next = rawTokens[i + 1];
      // Gabungkan angka murni + 1 huruf varian (mis. "663" + "b" -> "663b", "848" + "d" -> "848d")
      if (/^\d+$/.test(token) && next && /^[a-z]{1,2}$/.test(next)) {
        codes.push(`${token}${next}`);
        i += 1;
      } else {
        codes.push(token);
      }
    }
  }
  return Array.from(new Set(codes));
}

function extractBrandTokens(text: string): string[] {
  const tokens = normalizeMatchText(text).split(' ').filter(Boolean);
  return tokens.filter((t) => /^[a-z]{2,}$/.test(t));
}

function stripTrailingSizeSuffix(text: string): string {
  return text.replace(/\s+-\s*\d{1,2}\s*$/, '').trim();
}

export interface CatalogMatchCandidate {
  item: InventoryItem;
  score: number; // 0..100+
  matchReasons: string[];
  isDiscontinued: boolean;
}

export interface OcrItemMatchResult {
  status: OcrMatchStatus;
  bestCandidate: CatalogMatchCandidate | null;
  candidates: CatalogMatchCandidate[];
}

interface IndexedCatalogItem {
  item: InventoryItem;
  normalized: string;
  compact: string;
  folded: string;
  modelCodes: string[];
  modelCodesFolded: string[];
  brandTokens: string[];
  brandSkeletons: string[];
  isDiscontinued: boolean;
  lastCost: number;
}

function buildCatalogIndex(catalog: InventoryItem[]): IndexedCatalogItem[] {
  return catalog.map((item) => {
    const normalized = normalizeMatchText(item.nama_barang);
    const modelCodes = extractModelCodes(item.nama_barang);
    const brandTokens = extractBrandTokens(item.nama_barang);
    return {
      item,
      normalized,
      compact: normalizeCompactAlnum(item.nama_barang),
      folded: foldVisualChars(item.nama_barang),
      modelCodes,
      modelCodesFolded: modelCodes.map(foldVisualChars),
      brandTokens,
      brandSkeletons: brandTokens.map(buildConsonantSkeleton),
      isDiscontinued: Boolean(item.is_discontinued),
      lastCost: Number(item.harga_beli_terakhir || 0),
    };
  });
}

function evaluateCandidate(
  queryNorm: string,
  queryCompact: string,
  queryFolded: string,
  queryModelCodes: string[],
  queryModelCodesFolded: string[],
  queryBrandTokens: string[],
  queryBrandSkeletons: string[],
  queryPrice: number | null,
  fuseScore: number | null,
  entry: IndexedCatalogItem,
): CatalogMatchCandidate | null {
  let score = 0;
  const reasons: string[] = [];

  // 1. Exact normalized match
  const isExactNormalized = entry.normalized === queryNorm || entry.compact === queryCompact;
  if (isExactNormalized) {
    score += 75;
    reasons.push('Nama cocok persis');
  }

  // 2. Fuse.js base similarity
  if (fuseScore !== null && Number.isFinite(fuseScore)) {
    score += Math.round((1 - Math.min(1, fuseScore)) * 38);
  }

  // 3. Model code matching (critical for shoes/sandals SKUs like 663B, 848B, 524LC)
  let matchedCode: string | null = null;
  let numericBaseOnlyMatch = false;
  let codeConflict = false;

  if (queryModelCodes.length > 0 && entry.modelCodes.length > 0) {
    for (let qi = 0; qi < queryModelCodes.length; qi += 1) {
      const qCode = queryModelCodes[qi];
      const qFold = queryModelCodesFolded[qi];
      const exactCodeIdx = entry.modelCodes.findIndex(
        (c, idx) => c === qCode || entry.modelCodesFolded[idx] === qFold,
      );
      if (exactCodeIdx >= 0) {
        matchedCode = qCode.toUpperCase();
        break;
      }

      // Check numeric root match (e.g. 848b vs 848d) -> penalize variant mismatch
      const qDigits = qCode.replace(/[a-z]/g, '');
      const hasSameDigitsDifferentSuffix = entry.modelCodes.some((c) => {
        const cDigits = c.replace(/[a-z]/g, '');
        return qDigits.length >= 2 && cDigits === qDigits && c !== qCode;
      });
      if (hasSameDigitsDifferentSuffix) {
        numericBaseOnlyMatch = true;
        codeConflict = true;
      }
    }

    if (matchedCode) {
      score += 42;
      reasons.push(`Kode ${matchedCode} cocok`);
    } else if (codeConflict) {
      score -= 10;
    }
  } else if (queryModelCodes.length > 0 && entry.modelCodes.length === 0) {
    score -= 8;
  }

  // 4. Visual folded containment fallback
  if (!isExactNormalized && queryFolded.length >= 4 && entry.folded === queryFolded) {
    score += 35;
    if (!reasons.includes('Nama cocok persis')) {
      reasons.push('Karakter mirip');
    }
  }

  // 5. Brand consonant skeleton / ordered subsequence
  let brandMatched = false;
  for (let qi = 0; qi < queryBrandTokens.length; qi += 1) {
    const qt = queryBrandTokens[qi];
    const qSkel = queryBrandSkeletons[qi];
    const hit = entry.brandTokens.some((bt, bi) => {
      if (bt === qt) return true;
      const bSkel = entry.brandSkeletons[bi];
      if (qSkel.length >= 2 && bSkel === qSkel) return true;
      if (qt.length >= 2 && qt.length <= 4 && isOrderedSubsequence(qt, bt)) return true;
      return false;
    });
    if (hit) {
      brandMatched = true;
      break;
    }
  }

  if (brandMatched && !isExactNormalized) {
    score += 18;
    reasons.push('Singkatan merek mirip');
  }

  // 6. Price proximity boost (membedakan varian 848 B Rp 21.000 vs 848 D Rp 17.000)
  if (queryPrice !== null && queryPrice > 0 && entry.lastCost > 0) {
    const relDiff = Math.abs(queryPrice - entry.lastCost) / Math.max(queryPrice, entry.lastCost);
    if (relDiff <= 0.05) {
      score += 22;
      reasons.push('Harga cocok');
    } else if (relDiff <= 0.15) {
      score += 10;
      reasons.push('Harga dekat');
    } else if (relDiff > 0.4) {
      score -= 6;
    }
  }

  if (entry.isDiscontinued) {
    reasons.push('Discontinued');
    score -= 4;
  }

  // Filter out pure noise
  const hasMeaningfulSignal =
    isExactNormalized ||
    Boolean(matchedCode) ||
    (brandMatched && numericBaseOnlyMatch) ||
    (fuseScore !== null && fuseScore <= 0.45 && score >= 24) ||
    score >= 30;

  if (!hasMeaningfulSignal || score < 18) {
    return null;
  }

  return {
    item: entry.item,
    score: Math.max(0, score),
    matchReasons: reasons,
    isDiscontinued: entry.isDiscontinued,
  };
}

export function matchOcrItemsWithCatalog(
  ocrItems: Array<Pick<OcrExtractedItem, 'nama_barang' | 'harga_beli'> & { raw_text?: string }>,
  catalog: InventoryItem[],
  topN = 5,
  supplierAliases?: SupplierOcrAliasRule[],
): OcrItemMatchResult[] {
  if (catalog.length === 0) {
    return ocrItems.map(() => ({
      status: 'unmatched',
      bestCandidate: null,
      candidates: [],
    }));
  }

  // Pre-build normalized supplier alias map -> inventory_id for O(1) zero-token exact match
  const aliasMap = new Map<string, string>();
  if (supplierAliases && supplierAliases.length > 0) {
    for (const rule of supplierAliases) {
      const key = rule.normalized_alias || normalizeOcrAlias(rule.raw_alias);
      if (key.length >= 2 && rule.inventory_id) {
        aliasMap.set(key, rule.inventory_id);
      }
    }
  }
  const catalogById = new Map<string, InventoryItem>(catalog.map((c) => [c.id, c]));

  const indexed = buildCatalogIndex(catalog);
  const fuse = new Fuse(indexed, {
    keys: [
      { name: 'normalized', weight: 0.55 },
      { name: 'compact', weight: 0.25 },
      { name: 'folded', weight: 0.2 },
    ],
    threshold: 0.45,
    includeScore: true,
    ignoreLocation: true,
  });

  // Pre-build quick lookup maps
  const byModelDigitKey = new Map<string, number[]>();
  const bySkeletonKey = new Map<string, number[]>();
  indexed.forEach((entry, idx) => {
    for (const code of entry.modelCodes) {
      const digits = code.replace(/[a-z]/g, '');
      if (digits.length >= 2) {
        const list = byModelDigitKey.get(digits) ?? [];
        list.push(idx);
        byModelDigitKey.set(digits, list);
      }
    }
    for (const skel of entry.brandSkeletons) {
      if (skel.length >= 2) {
        const list = bySkeletonKey.get(skel) ?? [];
        list.push(idx);
        bySkeletonKey.set(skel, list);
      }
    }
  });

  return ocrItems.map((ocrItem) => {
    // 0. Check exact supplier alias map BEFORE fuzzy matching (0 extra AI tokens)
    if (aliasMap.size > 0) {
      const aliasCandidates = [
        normalizeOcrAlias(ocrItem.nama_barang || ''),
        normalizeOcrAlias(extractCleanAliasKey(null, ocrItem.raw_text)),
      ].filter((k) => k.length >= 2);
      for (const aliasKey of aliasCandidates) {
        const mappedInvId = aliasMap.get(aliasKey);
        if (!mappedInvId) continue;
        const mappedItem = catalogById.get(mappedInvId);
        if (!mappedItem) continue;
        const isDisc = Boolean(mappedItem.is_discontinued);
        const aliasCandidate: CatalogMatchCandidate = {
          item: mappedItem,
          score: 100,
          matchReasons: [isDisc ? 'Alias · Discontinued' : 'Alias supplier'],
          isDiscontinued: isDisc,
        };
        if (!isDisc) {
          return {
            status: 'exact',
            bestCandidate: aliasCandidate,
            candidates: [aliasCandidate],
          };
        }
        // Discontinued alias: NEVER auto-select — keep ambiguous/pending on top!
        return {
          status: 'ambiguous',
          bestCandidate: aliasCandidate,
          candidates: [aliasCandidate],
        };
      }
    }

    const cleanedName = stripTrailingSizeSuffix(ocrItem.nama_barang);
    const queryNorm = normalizeMatchText(cleanedName);
    const queryCompact = normalizeCompactAlnum(cleanedName);
    const queryFolded = foldVisualChars(cleanedName);
    const queryModelCodes = extractModelCodes(ocrItem.nama_barang);
    const queryModelCodesFolded = queryModelCodes.map(foldVisualChars);
    const queryBrandTokens = extractBrandTokens(cleanedName);
    const queryBrandSkeletons = queryBrandTokens.map(buildConsonantSkeleton);
    const queryPrice =
      ocrItem.harga_beli !== null && Number.isFinite(ocrItem.harga_beli) && ocrItem.harga_beli > 0
        ? ocrItem.harga_beli
        : null;

    if (!queryNorm) {
      return { status: 'unmatched', bestCandidate: null, candidates: [] };
    }

    // Gather candidate pool from Fuse + model digit index + brand skeleton index + exact check
    const fuseScores = new Map<number, number>();
    const pool = new Set<number>();

    const indexById = new Map<string, number>();
    indexed.forEach((e, i) => indexById.set(e.item.id, i));

    const fuseResults = fuse.search(queryNorm, { limit: 25 });
    for (const res of fuseResults) {
      const idx = indexById.get(res.item.item.id);
      if (idx !== undefined) {
        pool.add(idx);
        fuseScores.set(idx, res.score ?? 1);
      }
    }

    // Fallback search with compact query if codes have hyphens/spaces
    if (queryModelCodes.length > 0) {
      for (const qCode of queryModelCodes) {
        const digits = qCode.replace(/[a-z]/g, '');
        if (digits.length >= 2) {
          for (const idx of byModelDigitKey.get(digits) ?? []) {
            pool.add(idx);
          }
        }
      }
    }

    for (const skel of queryBrandSkeletons) {
      if (skel.length >= 2) {
        for (const idx of bySkeletonKey.get(skel) ?? []) {
          pool.add(idx);
        }
      }
    }

    // Guarantee exact normalized match is in pool even if catalog is huge
    for (let i = 0; i < indexed.length; i += 1) {
      if (indexed[i].normalized === queryNorm || indexed[i].compact === queryCompact) {
        pool.add(i);
      }
    }

    const scored: CatalogMatchCandidate[] = [];
    for (const idx of pool) {
      const entry = indexed[idx];
      const evaluated = evaluateCandidate(
        queryNorm,
        queryCompact,
        queryFolded,
        queryModelCodes,
        queryModelCodesFolded,
        queryBrandTokens,
        queryBrandSkeletons,
        queryPrice,
        fuseScores.get(idx) ?? null,
        entry,
      );
      if (evaluated) {
        scored.push(evaluated);
      }
    }

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.isDiscontinued !== b.isDiscontinued) return a.isDiscontinued ? 1 : -1;
      return a.item.nama_barang.localeCompare(b.item.nama_barang);
    });

    const candidates = scored.slice(0, topN);

    if (candidates.length === 0) {
      return { status: 'unmatched', bestCandidate: null, candidates: [] };
    }

    // Exact status ONLY when uniquely matching an active (non-discontinued) item
    const exactActiveMatches = indexed.filter(
      (e) =>
        !e.isDiscontinued &&
        (e.normalized === queryNorm || e.compact === queryCompact),
    );
    const exactDiscontinuedMatches = indexed.filter(
      (e) =>
        e.isDiscontinued &&
        (e.normalized === queryNorm || e.compact === queryCompact),
    );

    if (exactActiveMatches.length === 1 && exactDiscontinuedMatches.length === 0) {
      const best = candidates.find((c) => c.item.id === exactActiveMatches[0].item.id) ?? candidates[0];
      return {
        status: 'exact',
        bestCandidate: best,
        candidates,
      };
    }

    // Discontinued exact matches or fuzzy/multi matches ALWAYS stay 'ambiguous' (Perlu Dicocokkan)
    return {
      status: 'ambiguous',
      bestCandidate: candidates[0],
      candidates,
    };
  });
}

export interface SupplierLike {
  id: string;
  nama: string;
  kontak?: string | null;
}

export function matchOcrSupplier<T extends SupplierLike>(
  supplierName: string | null | undefined,
  suppliers: T[],
): T | null {
  if (!supplierName || suppliers.length === 0) return null;
  const targetNorm = normalizeMatchText(supplierName);
  if (!targetNorm) return null;

  const exact = suppliers.find((s) => normalizeMatchText(s.nama) === targetNorm);
  if (exact) return exact;

  const fuse = new Fuse(suppliers, {
    keys: ['nama'],
    threshold: 0.4,
    includeScore: true,
    ignoreLocation: true,
  });

  const hits = fuse.search(targetNorm, { limit: 1 });
  if (hits.length > 0 && (hits[0].score ?? 1) <= 0.35) {
    return hits[0].item;
  }
  return null;
}
