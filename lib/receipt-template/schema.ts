import { z } from 'zod';

export const RECEIPT_TYPES = ['SALE', 'RETURN', 'SHIFT_REPORT'] as const;
export type ReceiptType = (typeof RECEIPT_TYPES)[number];

export const ELEMENT_TYPES = [
  'text',
  'lr',
  'divider',
  'spacer',
  'image',
  'qrcode',
  'qr_footer',
  'cut',
  'open_drawer',
] as const;
export type ReceiptElementType = (typeof ELEMENT_TYPES)[number];

export const TEXT_ALIGNS = ['left', 'center', 'right'] as const;
export type ReceiptTextAlign = (typeof TEXT_ALIGNS)[number];

export const TEXT_FONTS = ['A', 'B'] as const;
export type ReceiptTextFont = (typeof TEXT_FONTS)[number];

export const TEXT_SIZES = ['1x1', '1x2', '2x1', '2x2'] as const;
export type ReceiptTextSize = (typeof TEXT_SIZES)[number];

export const IMAGE_FALLBACKS = ['store_logo', 'none'] as const;
export type ReceiptImageFallback = (typeof IMAGE_FALLBACKS)[number];

export const CUT_MODES = ['full', 'partial'] as const;
export type ReceiptCutMode = (typeof CUT_MODES)[number];

export const SUPPORTED_SCHEMA_VERSION = 2;
export const MAX_TEMPLATE_JSON_BYTES = 64 * 1024;
export const MAX_BANDS = 20;
export const MAX_ELEMENTS_PER_BAND = 100;

export const ALLOWED_LOGO_EXTENSIONS = new Set([
  'bmp',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'gif',
]);

export function isSafeLogoName(val: string): boolean {
  const trimmed = val.trim();
  if (!trimmed) return true;
  if (
    trimmed.includes('..') ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    trimmed.includes('"') ||
    /[\x00-\x1F\x7F]/.test(trimmed)
  ) {
    return false;
  }
  const dotIdx = trimmed.lastIndexOf('.');
  if (dotIdx <= 0) return false;
  const ext = trimmed.slice(dotIdx + 1).toLowerCase();
  return ALLOWED_LOGO_EXTENSIONS.has(ext);
}

/**
 * Matches EscPosCommands.SanitizeToAscii in BMSPOS.Core and _sanitizeAscii in android-pos.
 */
export function sanitizeToAscii(text: string): string {
  if (!text) return '';
  let out = '';
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    if (ch === '\u2013' || ch === '\u2014' || ch === '\u2212') {
      out += '-';
    } else if (ch === '\u2018' || ch === '\u2019' || ch === '\u201B') {
      out += "'";
    } else if (ch === '\u201C' || ch === '\u201D' || ch === '\u201F') {
      out += '"';
    } else if (ch === '\u2022' || ch === '\u00B7') {
      out += '*';
    } else if (ch === '\u00D7') {
      out += 'x';
    } else if (ch === '\u00A0' || ch === '\r' || ch === '\n' || ch === '\t') {
      out += ' ';
    } else if (code >= 0x20 && code <= 0x7e) {
      out += ch;
    } else {
      out += '?';
    }
  }
  return out;
}

export function sanitizeDividerChar(raw?: string | null): string {
  const source = raw && raw.length > 0 ? raw : '-';
  const sanitized = sanitizeToAscii(source);
  return sanitized.length > 0 ? sanitized[0] : '-';
}

export const receiptElementSchema = z
  .object({
    type: z.enum(ELEMENT_TYPES),
    when: z.string().max(256).optional(),
    align: z.enum(TEXT_ALIGNS).optional(),
    bold: z.boolean().optional(),
    font: z.enum(TEXT_FONTS).optional(),
    // Strict string enum: numeric `size` breaks C# deserialization of ReceiptElement.
    size: z.enum(TEXT_SIZES).optional(),
    wrap: z.boolean().optional(),
    value: z.string().max(1024).optional(),
    left: z.string().max(256).optional(),
    right: z.string().max(256).optional(),
    char: z.string().min(1).max(1).optional(),
    lines: z
      .union([
        z.number().int().min(1).max(5),
        z.array(z.string().max(128)).max(3),
      ])
      .optional(),
    logo_name: z
      .string()
      .max(128)
      .refine((v) => isSafeLogoName(v), {
        message: 'Nama file logo tidak aman atau ekstensi tidak didukung.',
      })
      .optional(),
    max_width_px: z.number().int().min(1).max(576).optional(),
    threshold: z.number().int().min(1).max(254).optional(),
    fallback: z.enum(IMAGE_FALLBACKS).optional(),
    qr: z.string().max(512).optional(),
    mode: z.enum(CUT_MODES).optional(),
  })
  .superRefine((el, ctx) => {
    if (el.type === 'image' && el.max_width_px !== undefined && el.max_width_px < 8) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['max_width_px'],
        message: 'Lebar gambar minimal 8 px.',
      });
    }
    if (el.type === 'qrcode' && el.max_width_px !== undefined && el.max_width_px > 8) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['max_width_px'],
        message: 'Ukuran modul QR code harus 1..8.',
      });
    }
    if (el.type === 'spacer' && el.lines !== undefined && typeof el.lines !== 'number') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['lines'],
        message: 'spacer.lines harus berupa angka 1..5.',
      });
    }
    if (el.type === 'qr_footer' && el.lines !== undefined && !Array.isArray(el.lines)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['lines'],
        message: 'qr_footer.lines harus berupa array maksimal 3 baris.',
      });
    }
  });

export type ReceiptElement = z.infer<typeof receiptElementSchema>;

export const receiptBandSchema = z
  .object({
    name: z.string().trim().min(1, 'Nama band wajib diisi').max(64),
    kind: z.enum(['static', 'repeat']),
    source: z.string().trim().min(1).max(64).optional(),
    as: z.string().trim().min(1).max(32).optional(),
    when: z.string().max(256).optional(),
    elements: z.array(receiptElementSchema).max(MAX_ELEMENTS_PER_BAND),
  })
  .superRefine((band, ctx) => {
    if (band.kind === 'repeat' && (!band.source || band.source.trim().length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['source'],
        message: 'Band repeat wajib memiliki source (mis. "items").',
      });
    }
  });

export type ReceiptBand = z.infer<typeof receiptBandSchema>;

const textEncoder = new TextEncoder();

export function getTemplateByteSize(doc: unknown): number {
  try {
    return textEncoder.encode(JSON.stringify(doc)).length;
  } catch {
    return 0;
  }
}

export const receiptTemplateDocSchema = z
  .object({
    schema_version: z.literal(SUPPORTED_SCHEMA_VERSION),
    type: z.enum(RECEIPT_TYPES),
    auto_cut: z.boolean().default(true),
    bands: z.array(receiptBandSchema).min(1, 'Minimal harus ada 1 band').max(MAX_BANDS),
  })
  .superRefine((doc, ctx) => {
    const bytes = getTemplateByteSize(doc);
    if (bytes > MAX_TEMPLATE_JSON_BYTES) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Ukuran template JSON (${(bytes / 1024).toFixed(1)} KB) melebihi batas 64 KB.`,
      });
    }
  });

export type ReceiptTemplateDoc = z.infer<typeof receiptTemplateDocSchema>;

export const receiptTemplateBodySchema = z
  .object({
    name: z.string().trim().min(1, 'Nama template wajib diisi').max(120),
    type: z.enum(RECEIPT_TYPES),
    gudang_id: z.uuid().nullable().optional().default(null),
    is_active: z.boolean().optional().default(false),
    template: receiptTemplateDocSchema,
  })
  .superRefine((body, ctx) => {
    if (body.type !== body.template.type) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['template', 'type'],
        message: `Tipe dokumen JSON (${body.template.type}) harus sama dengan tipe template (${body.type}).`,
      });
    }
  });

export type ReceiptTemplateBody = z.infer<typeof receiptTemplateBodySchema>;

export function unwrapJsonString(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  let current: string = raw.trim();
  for (let i = 0; i < 2; i++) {
    try {
      const parsed: unknown = JSON.parse(current);
      if (typeof parsed === 'string') {
        current = parsed.trim();
        continue;
      }
      return parsed;
    } catch {
      return raw;
    }
  }
  return current;
}

export function parseReceiptTemplateDoc(raw: unknown): {
  data: ReceiptTemplateDoc | null;
  error: string | null;
} {
  const unwrapped = unwrapJsonString(raw);
  const parsed = receiptTemplateDocSchema.safeParse(unwrapped);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const path = first?.path?.length ? `${first.path.join('.')}: ` : '';
    return { data: null, error: `${path}${first?.message ?? 'Format template tidak valid.'}` };
  }
  return { data: parsed.data, error: null };
}

export function extractLogoNamesFromDoc(doc: ReceiptTemplateDoc | null | undefined): string[] {
  if (!doc) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const band of doc.bands) {
    for (const el of band.elements) {
      if (el.type !== 'image') continue;
      const name = el.logo_name?.trim() ?? '';
      if (!name || name.includes('{{') || !isSafeLogoName(name)) continue;
      const key = name.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        result.push(name);
      }
    }
  }
  return result;
}

export function extractReferencedLogoNames(
  rows: ReadonlyArray<{ template: unknown }>,
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const row of rows) {
    const { data } = parseReceiptTemplateDoc(row.template);
    if (!data) continue;
    for (const name of extractLogoNamesFromDoc(data)) {
      const key = name.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        result.push(name);
      }
    }
  }
  return result.sort((a, b) => a.localeCompare(b));
}

export function createDefaultElement(type: ReceiptElementType): ReceiptElement {
  switch (type) {
    case 'text':
      return { type: 'text', align: 'left', wrap: true, value: 'Teks Baru' };
    case 'lr':
      return { type: 'lr', left: 'Label', right: 'Nilai' };
    case 'divider':
      return { type: 'divider', char: '-' };
    case 'spacer':
      return { type: 'spacer', lines: 1 };
    case 'image':
      return {
        type: 'image',
        logo_name: '',
        align: 'center',
        max_width_px: 90,
        threshold: 128,
        fallback: 'store_logo',
      };
    case 'qrcode':
      return { type: 'qrcode', align: 'center', max_width_px: 2, value: '{{tx.nomor_struk}}' };
    case 'qr_footer':
      return {
        type: 'qr_footer',
        qr: '{{tx.nomor_struk}}',
        lines: ['{{tx.nomor_struk}}', 'Tukar Wajib Pakai Struk.', 'Terimakasih'],
      };
    case 'cut':
      return { type: 'cut', mode: 'full' };
    case 'open_drawer':
      return { type: 'open_drawer', when: 'flags.open_drawer' };
  }
}

export function createStarterTemplate(type: ReceiptType): ReceiptTemplateDoc {
  if (type === 'RETURN') {
    return {
      schema_version: 2,
      type: 'RETURN',
      auto_cut: true,
      bands: [
        {
          name: 'header',
          kind: 'static',
          elements: [
            { type: 'image', logo_name: '', align: 'center', max_width_px: 90, threshold: 128, fallback: 'store_logo' },
            { type: 'text', align: 'center', bold: true, value: '{{store.name}}', when: '!flags.logo_printed' },
            { type: 'text', align: 'center', value: '{{store.address}}', when: "store.address != ''" },
            { type: 'text', align: 'center', value: '{{store.phone}}', when: "store.phone != ''" },
            { type: 'divider', char: '-' },
            { type: 'text', align: 'center', bold: true, value: 'BUKTI RETUR PENJUALAN' },
            { type: 'text', value: 'Tanggal  : {{return.created_at | date:dd-MM-yyyy HH.mm}}' },
            { type: 'text', wrap: true, value: 'Alasan   : {{return.note}}' },
            { type: 'divider', char: '-' },
          ],
        },
        {
          name: 'items',
          kind: 'repeat',
          source: 'items',
          as: 'item',
          elements: [
            { type: 'text', wrap: true, value: '{{item.nama_barang}}', when: '!item.is_free' },
            { type: 'text', wrap: true, value: '{{item.nama_barang}} [Gratis]', when: 'item.is_free' },
            { type: 'lr', left: '{{item.qty}} x @ {{item.unit_refund | num}}', right: '{{item.subtotal_refund | num}}' },
          ],
        },
        {
          name: 'footer',
          kind: 'static',
          elements: [
            { type: 'divider', char: '-' },
            { type: 'lr', left: 'TOTAL REFUND', right: '{{return.total_refund | num}}', bold: true },
            { type: 'spacer', lines: 1 },
            { type: 'text', align: 'center', value: 'Terimakasih' },
            { type: 'cut', mode: 'full' },
            { type: 'open_drawer', when: 'flags.open_drawer' },
          ],
        },
      ],
    };
  }

  if (type === 'SHIFT_REPORT') {
    return {
      schema_version: 2,
      type: 'SHIFT_REPORT',
      auto_cut: true,
      bands: [
        {
          name: 'header',
          kind: 'static',
          elements: [
            { type: 'text', align: 'center', bold: true, value: '{{store.name}}' },
            { type: 'text', align: 'center', value: '{{shift.gudang_name}}', when: "shift.gudang_name != ''" },
            { type: 'text', align: 'center', bold: true, value: '{{shift.report_title}}' },
            { type: 'divider', char: '-' },
            { type: 'text', value: 'Kasir  : {{shift.cashier_name}}' },
            { type: 'text', value: 'Waktu  : {{shift.start_time}} - {{shift.end_time}}' },
            { type: 'divider', char: '-' },
          ],
        },
        {
          name: 'summary',
          kind: 'static',
          elements: [
            { type: 'lr', left: 'Setoran Awal', right: '{{shift.setoran_awal | num}}' },
            { type: 'lr', left: 'Kas Masuk', right: '{{shift.kas_masuk | num}}', when: 'flags.has_kas_masuk' },
            { type: 'lr', left: 'Total Jual Tunai', right: '{{shift.total_penjualan | num}}' },
            { type: 'lr', left: 'Total Jual QRIS', right: '{{shift.total_qris | num}}' },
            { type: 'lr', left: 'Total Penjualan', right: '{{shift.total_semua_penjualan | num}}', bold: true },
            { type: 'lr', left: 'Total Retur', right: '{{shift.total_retur | num}}' },
            { type: 'lr', left: 'Total Tarik', right: '{{shift.total_penarikan | num}}' },
            { type: 'divider', char: '-' },
            { type: 'lr', left: 'Saldo Sistem', right: '{{shift.saldo_sistem | num}}', bold: true },
            { type: 'lr', left: 'Total Fisik', right: '{{shift.uang_fisik | num}}' },
            { type: 'lr', left: 'Selisih', right: '{{shift.selisih | signed}}' },
            { type: 'lr', left: 'Uang Disetor', right: '{{shift.uang_disetor | num}}' },
            { type: 'lr', left: 'Sisa Laci', right: '{{shift.sisa_laci | num}}' },
            { type: 'spacer', lines: 2 },
            { type: 'cut', mode: 'full' },
            { type: 'open_drawer', when: 'flags.open_drawer' },
          ],
        },
      ],
    };
  }

  return {
    schema_version: 2,
    type: 'SALE',
    auto_cut: true,
    bands: [
      {
        name: 'header',
        kind: 'static',
        elements: [
          { type: 'image', logo_name: '', align: 'center', max_width_px: 90, threshold: 128, fallback: 'store_logo' },
          { type: 'text', align: 'center', bold: true, value: '{{store.name}}', when: '!flags.logo_printed' },
          { type: 'text', align: 'center', value: '{{store.outlet_name}}', when: "store.outlet_name != ''" },
          { type: 'text', align: 'center', value: '{{store.address}}', when: "store.address != ''" },
          { type: 'text', align: 'center', value: '{{store.phone}}', when: "store.phone != ''" },
          { type: 'divider', char: '-' },
        ],
      },
      {
        name: 'items',
        kind: 'repeat',
        source: 'items',
        as: 'item',
        elements: [
          { type: 'text', wrap: true, value: '{{item.nama_barang}}', when: '!item.is_free' },
          { type: 'text', wrap: true, value: '{{item.nama_barang}} [Gratis]', when: 'item.is_free' },
          { type: 'lr', left: '{{item.qty}} x @ {{item.harga_jual | num}}', right: '{{item.subtotal_sebelum_diskon | num}}', when: 'item.is_free' },
          { type: 'lr', left: '  Diskon', right: '-{{item.subtotal_diskon | num}}', when: 'item.is_free' },
          { type: 'lr', left: '', right: '0', when: 'item.is_free' },
          { type: 'lr', left: '{{item.qty}} x @ {{item.harga_jual | num}}', right: '{{item.subtotal_sebelum_diskon | num}}', when: '!item.is_free && item.diskon > 0' },
          { type: 'lr', left: '  Diskon @ {{item.diskon | num}}', right: '-{{item.subtotal_diskon | num}}', when: '!item.is_free && item.diskon > 0 && item.qty > 1' },
          { type: 'lr', left: '  Diskon', right: '-{{item.subtotal_diskon | num}}', when: '!item.is_free && item.diskon > 0 && item.qty == 1' },
          { type: 'lr', left: '{{item.qty}} x @ {{item.harga_jual | num}}', right: '{{item.subtotal_final | num}}', when: '!item.is_free && item.diskon == 0' },
        ],
      },
      {
        name: 'summary',
        kind: 'static',
        elements: [
          { type: 'divider', char: '-' },
          { type: 'text', font: 'B', value: 'Total barang dibeli : {{tx.total_qty}}' },
          { type: 'lr', left: 'SUBTOTAL', right: '{{tx.subtotal | num}}', when: 'flags.has_any_summary_discount' },
          { type: 'lr', left: 'DISKON', right: '-{{tx.diskon_global | num}}', when: 'flags.has_global_discount' },
          { type: 'lr', left: 'DISKON TIER ({{tx.tier_discount_pct | num}}%)', right: '-{{tx.diskon_tier | num}}', when: 'flags.has_member_discount && tx.tier_discount_pct > 0' },
          { type: 'lr', left: 'DISKON TIER', right: '-{{tx.diskon_tier | num}}', when: 'flags.has_member_discount && tx.tier_discount_pct == 0' },
          { type: 'lr', left: 'TUKAR POIN ({{tx.points_redeemed | num}})', right: '-{{tx.points_redeemed | num}}', when: 'flags.has_points_redeemed' },
          { type: 'divider', char: '-' },
          { type: 'lr', left: 'TOTAL', right: '{{tx.total | num}}', bold: true },
          { type: 'lr', left: 'TUNAI', right: '{{tx.cash_amount | num}}', when: 'flags.has_cash' },
          { type: 'lr', left: 'NON TUNAI', right: '{{tx.qris_amount | num}}', when: 'flags.has_qris' },
          { type: 'lr', left: 'KEMBALI', right: '{{tx.kembalian | num}}' },
          { type: 'divider', char: '=', when: 'flags.has_discount' },
          { type: 'lr', left: 'Anda Hemat', right: '{{tx.anda_hemat | num}}', when: 'flags.has_discount' },
          { type: 'divider', char: '=', when: 'flags.has_discount' },
          { type: 'spacer', lines: 1 },
        ],
      },
      {
        name: 'member',
        kind: 'static',
        when: 'flags.has_member',
        elements: [
          { type: 'divider', char: '-' },
          { type: 'text', align: 'center', bold: true, value: 'MEMBER: {{member.name | upper}}' },
          { type: 'text', align: 'center', value: 'Total Poin Anda: {{member.points | num}}', when: 'flags.has_member_points' },
          { type: 'text', align: 'center', value: 'Poin Didapat: +{{tx.points_earned | num}} Poin', when: '!flags.has_member_points && flags.has_points_earned' },
          { type: 'text', align: 'center', value: 'Kumpulkan {{member.points_needed | num}} poin lagi', when: 'flags.has_next_tier' },
          { type: 'text', align: 'center', value: 'untuk menjadi member {{member.next_tier_name}}', when: 'flags.has_next_tier' },
          { type: 'text', align: 'center', value: 'dan dapatkan diskon {{member.next_tier_discount_pct | num}}%!', when: 'flags.has_next_tier' },
          { type: 'divider', char: '-' },
          { type: 'spacer', lines: 1 },
        ],
      },
      {
        name: 'footer',
        kind: 'static',
        elements: [
          { type: 'qr_footer', qr: '{{tx.nomor_struk}}', lines: ['{{tx.nomor_struk}}', 'Tukar Wajib Pakai Struk.', 'Terimakasih'] },
          { type: 'spacer', lines: 1 },
          { type: 'cut', mode: 'full' },
          { type: 'open_drawer', when: 'flags.open_drawer' },
        ],
      },
    ],
  };
}

export type FieldGroup = 'store' | 'tx' | 'return' | 'shift' | 'item' | 'member' | 'flags';

export interface ReceiptFieldDef {
  path: string;
  label: string;
  group: FieldGroup;
  dataType: 'string' | 'number' | 'boolean' | 'date';
  defaultFilter?: string;
  note?: string;
  desktopOnly?: boolean;
  deprecated?: boolean;
}

export const FIELD_GROUP_META: Record<
  FieldGroup,
  { label: string; chipClass: string; dotClass: string }
> = {
  store: {
    label: 'Toko / Cabang',
    chipClass: 'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-800',
    dotClass: 'bg-sky-500',
  },
  tx: {
    label: 'Transaksi',
    chipClass: 'bg-indigo-100 text-indigo-800 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-800',
    dotClass: 'bg-indigo-500',
  },
  return: {
    label: 'Retur',
    chipClass: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800',
    dotClass: 'bg-rose-500',
  },
  shift: {
    label: 'Shift / Kasir',
    chipClass: 'bg-teal-100 text-teal-800 border-teal-200 dark:bg-teal-950/60 dark:text-teal-200 dark:border-teal-800',
    dotClass: 'bg-teal-500',
  },
  item: {
    label: 'Item (Repeat)',
    chipClass: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800',
    dotClass: 'bg-amber-500',
  },
  member: {
    label: 'Member & Poin',
    chipClass: 'bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-950/60 dark:text-purple-200 dark:border-purple-800',
    dotClass: 'bg-purple-500',
  },
  flags: {
    label: 'Kondisi (Flag)',
    chipClass: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800',
    dotClass: 'bg-emerald-500',
  },
};

export const RECEIPT_FILTERS = [
  { value: '', label: 'Tanpa filter' },
  { value: 'num', label: 'num (15.000)' },
  { value: 'currency', label: 'currency (Rp 15.000)' },
  { value: 'signed', label: 'signed (+5.000 / -5.000)' },
  { value: 'upper', label: 'upper (HURUF BESAR)' },
  { value: 'lower', label: 'lower (huruf kecil)' },
  { value: 'date:dd-MM-yyyy HH.mm', label: 'date (dd-MM-yyyy HH.mm)' },
  { value: 'date:dd MMM yyyy', label: 'date (dd MMM yyyy)' },
] as const;

const STORE_FIELDS: ReceiptFieldDef[] = [
  { path: 'store.name', label: 'Nama Toko', group: 'store', dataType: 'string' },
  { path: 'store.outlet_name', label: 'Nama Cabang / Gudang', group: 'store', dataType: 'string' },
  { path: 'store.address', label: 'Alamat Toko', group: 'store', dataType: 'string' },
  { path: 'store.phone', label: 'Telepon / WA Toko', group: 'store', dataType: 'string' },
  // Note: store.logo_name intentionally omitted because C# & Dart always set it to "".
];

const SALE_FIELDS: ReceiptFieldDef[] = [
  { path: 'tx.nomor_struk', label: 'Nomor Struk', group: 'tx', dataType: 'string' },
  { path: 'tx.no_nota', label: 'Nomor Nota', group: 'tx', dataType: 'string' },
  { path: 'tx.created_at', label: 'Waktu Transaksi', group: 'tx', dataType: 'date', defaultFilter: 'date:dd-MM-yyyy HH.mm' },
  { path: 'tx.cashier_name', label: 'Nama Kasir', group: 'tx', dataType: 'string' },
  { path: 'tx.payment_method', label: 'Metode Pembayaran', group: 'tx', dataType: 'string' },
  { path: 'tx.total_qty', label: 'Total Qty Barang', group: 'tx', dataType: 'number' },
  { path: 'tx.subtotal', label: 'Subtotal', group: 'tx', dataType: 'number', defaultFilter: 'num' },
  { path: 'tx.diskon_global', label: 'Diskon Nota / Global', group: 'tx', dataType: 'number', defaultFilter: 'num' },
  { path: 'tx.diskon_tier', label: 'Diskon Tier Member', group: 'tx', dataType: 'number', defaultFilter: 'num' },
  { path: 'tx.tier_discount_pct', label: 'Persen Diskon Tier', group: 'tx', dataType: 'number', defaultFilter: 'num' },
  { path: 'tx.points_earned', label: 'Poin Didapat', group: 'tx', dataType: 'number', defaultFilter: 'num' },
  { path: 'tx.points_redeemed', label: 'Poin Ditukar', group: 'tx', dataType: 'number', defaultFilter: 'num' },
  { path: 'tx.total', label: 'Total Akhir', group: 'tx', dataType: 'number', defaultFilter: 'num' },
  { path: 'tx.cash_amount', label: 'Bayar Tunai', group: 'tx', dataType: 'number', defaultFilter: 'num' },
  { path: 'tx.qris_amount', label: 'Bayar Non-Tunai / QRIS', group: 'tx', dataType: 'number', defaultFilter: 'num' },
  { path: 'tx.kembalian', label: 'Kembalian', group: 'tx', dataType: 'number', defaultFilter: 'num' },
  { path: 'tx.anda_hemat', label: 'Total Anda Hemat', group: 'tx', dataType: 'number', defaultFilter: 'num' },
  { path: 'member.name', label: 'Nama Member', group: 'member', dataType: 'string' },
  { path: 'member.points', label: 'Saldo Total Poin Member', group: 'member', dataType: 'number', defaultFilter: 'num', desktopOnly: true, note: 'Tersedia di Desktop; di Android gunakan flags.has_member_points.' },
  { path: 'member.tier_name', label: 'Nama Tier Saat Ini', group: 'member', dataType: 'string', desktopOnly: true },
  { path: 'member.next_tier_name', label: 'Nama Tier Berikutnya', group: 'member', dataType: 'string', desktopOnly: true },
  { path: 'member.next_tier_discount_pct', label: 'Diskon Tier Berikutnya (%)', group: 'member', dataType: 'number', defaultFilter: 'num', desktopOnly: true },
  { path: 'member.points_needed', label: 'Poin Menuju Tier Berikutnya', group: 'member', dataType: 'number', defaultFilter: 'num', desktopOnly: true },
  { path: 'flags.logo_printed', label: 'Logo Berhasil Dicetak', group: 'flags', dataType: 'boolean' },
  { path: 'flags.has_discount', label: 'Ada Hemat / Diskon', group: 'flags', dataType: 'boolean' },
  { path: 'flags.has_global_discount', label: 'Ada Diskon Nota', group: 'flags', dataType: 'boolean' },
  { path: 'flags.has_member_discount', label: 'Ada Diskon Member', group: 'flags', dataType: 'boolean' },
  { path: 'flags.has_points_earned', label: 'Ada Poin Didapat', group: 'flags', dataType: 'boolean' },
  { path: 'flags.has_points_redeemed', label: 'Ada Poin Ditukar', group: 'flags', dataType: 'boolean' },
  { path: 'flags.has_any_summary_discount', label: 'Ada Diskon Ringkasan', group: 'flags', dataType: 'boolean' },
  { path: 'flags.has_member', label: 'Ada Member', group: 'flags', dataType: 'boolean' },
  { path: 'flags.has_member_points', label: 'Saldo Poin Tersedia', group: 'flags', dataType: 'boolean', desktopOnly: true, note: 'True di Desktop, false di Android.' },
  { path: 'flags.has_next_tier', label: 'Ada Info Tier Berikutnya', group: 'flags', dataType: 'boolean', desktopOnly: true },
  { path: 'flags.has_cash', label: 'Ada Pembayaran Tunai', group: 'flags', dataType: 'boolean' },
  { path: 'flags.has_qris', label: 'Ada Pembayaran QRIS', group: 'flags', dataType: 'boolean' },
  { path: 'flags.auto_open_drawer', label: 'Setting Auto-Open Drawer', group: 'flags', dataType: 'boolean' },
  { path: 'flags.open_drawer', label: 'Boleh Buka Laci Kas', group: 'flags', dataType: 'boolean' },
];

const SALE_ITEM_FIELDS: ReceiptFieldDef[] = [
  { path: 'item.nama_barang', label: 'Nama Barang', group: 'item', dataType: 'string' },
  { path: 'item.qty', label: 'Qty', group: 'item', dataType: 'number' },
  { path: 'item.harga_jual', label: 'Harga Jual Satuan', group: 'item', dataType: 'number', defaultFilter: 'num' },
  { path: 'item.diskon', label: 'Diskon Satuan', group: 'item', dataType: 'number', defaultFilter: 'num' },
  { path: 'item.harga_final', label: 'Harga Akhir Satuan', group: 'item', dataType: 'number', defaultFilter: 'num' },
  { path: 'item.subtotal_sebelum_diskon', label: 'Subtotal Sebelum Diskon', group: 'item', dataType: 'number', defaultFilter: 'num' },
  { path: 'item.subtotal_diskon', label: 'Subtotal Diskon', group: 'item', dataType: 'number', defaultFilter: 'num' },
  { path: 'item.subtotal_final', label: 'Subtotal Akhir', group: 'item', dataType: 'number', defaultFilter: 'num' },
  { path: 'item.is_complimentary', label: 'Item Pelengkap', group: 'item', dataType: 'boolean' },
  { path: 'item.is_free', label: 'Item Gratis', group: 'item', dataType: 'boolean' },
  { path: 'item.discount_label', label: 'Label Diskon (Legacy)', group: 'item', dataType: 'string', deprecated: true, note: 'Pakai {{item.diskon | num}} (Android tanpa titik ribuan).' },
];

const RETURN_FIELDS: ReceiptFieldDef[] = [
  { path: 'return.original_nota', label: 'Nomor Nota Asal', group: 'return', dataType: 'string' },
  { path: 'return.created_at', label: 'Waktu Retur', group: 'return', dataType: 'date', defaultFilter: 'date:dd-MM-yyyy HH.mm' },
  { path: 'return.cashier_name', label: 'Nama Kasir', group: 'return', dataType: 'string' },
  { path: 'return.note', label: 'Alasan Retur', group: 'return', dataType: 'string' },
  { path: 'return.total_refund', label: 'Total Refund', group: 'return', dataType: 'number', defaultFilter: 'num' },
  { path: 'return.total_qty', label: 'Total Qty Retur', group: 'return', dataType: 'number' },
  { path: 'flags.logo_printed', label: 'Logo Berhasil Dicetak', group: 'flags', dataType: 'boolean' },
  { path: 'flags.auto_open_drawer', label: 'Setting Auto-Open Drawer', group: 'flags', dataType: 'boolean' },
  { path: 'flags.open_drawer', label: 'Boleh Buka Laci Kas', group: 'flags', dataType: 'boolean' },
];

const RETURN_ITEM_FIELDS: ReceiptFieldDef[] = [
  { path: 'item.nama_barang', label: 'Nama Barang', group: 'item', dataType: 'string' },
  { path: 'item.qty', label: 'Qty Retur', group: 'item', dataType: 'number' },
  { path: 'item.harga_jual', label: 'Harga Jual Awal', group: 'item', dataType: 'number', defaultFilter: 'num' },
  { path: 'item.unit_refund', label: 'Refund Satuan', group: 'item', dataType: 'number', defaultFilter: 'num' },
  { path: 'item.subtotal_refund', label: 'Subtotal Refund', group: 'item', dataType: 'number', defaultFilter: 'num' },
  { path: 'item.is_complimentary', label: 'Item Pelengkap', group: 'item', dataType: 'boolean' },
  { path: 'item.is_free', label: 'Item Gratis', group: 'item', dataType: 'boolean' },
];

const SHIFT_FIELDS: ReceiptFieldDef[] = [
  { path: 'shift.report_title', label: 'Judul Laporan (X/Z-REPORT)', group: 'shift', dataType: 'string' },
  { path: 'shift.is_z_report', label: 'Adalah Z-Report', group: 'shift', dataType: 'boolean' },
  { path: 'shift.cashier_name', label: 'Nama Kasir', group: 'shift', dataType: 'string' },
  { path: 'shift.gudang_name', label: 'Nama Cabang / Gudang', group: 'shift', dataType: 'string' },
  { path: 'shift.start_time', label: 'Jam Mulai Shift', group: 'shift', dataType: 'string' },
  { path: 'shift.end_time', label: 'Jam Selesai Shift', group: 'shift', dataType: 'string' },
  { path: 'shift.setoran_awal', label: 'Setoran / Modal Awal', group: 'shift', dataType: 'number', defaultFilter: 'num' },
  { path: 'shift.kas_masuk', label: 'Kas Masuk', group: 'shift', dataType: 'number', defaultFilter: 'num' },
  { path: 'shift.total_penjualan', label: 'Total Jual Tunai', group: 'shift', dataType: 'number', defaultFilter: 'num' },
  { path: 'shift.total_qris', label: 'Total Jual QRIS', group: 'shift', dataType: 'number', defaultFilter: 'num' },
  { path: 'shift.total_semua_penjualan', label: 'Total Semua Penjualan', group: 'shift', dataType: 'number', defaultFilter: 'num' },
  { path: 'shift.total_retur', label: 'Total Retur', group: 'shift', dataType: 'number', defaultFilter: 'num' },
  { path: 'shift.total_penarikan', label: 'Total Tarik / Kas Keluar', group: 'shift', dataType: 'number', defaultFilter: 'num' },
  { path: 'shift.saldo_sistem', label: 'Saldo Sistem', group: 'shift', dataType: 'number', defaultFilter: 'num' },
  { path: 'shift.uang_fisik', label: 'Uang Fisik', group: 'shift', dataType: 'number', defaultFilter: 'num' },
  { path: 'shift.selisih', label: 'Selisih Kas', group: 'shift', dataType: 'number', defaultFilter: 'signed' },
  { path: 'shift.uang_disetor', label: 'Uang Disetor', group: 'shift', dataType: 'number', defaultFilter: 'num' },
  { path: 'shift.sisa_laci', label: 'Sisa Laci', group: 'shift', dataType: 'number', defaultFilter: 'num' },
  { path: 'flags.has_kas_masuk', label: 'Ada Kas Masuk', group: 'flags', dataType: 'boolean' },
  { path: 'flags.is_z_report', label: 'Mode Z-Report', group: 'flags', dataType: 'boolean' },
  { path: 'flags.auto_open_drawer', label: 'Setting Auto-Open Drawer', group: 'flags', dataType: 'boolean' },
  { path: 'flags.open_drawer', label: 'Boleh Buka Laci Kas', group: 'flags', dataType: 'boolean' },
];

export function getReceiptFields(
  type: ReceiptType,
  opts?: { includeItemFields?: boolean; itemAlias?: string; includeDeprecated?: boolean },
): ReceiptFieldDef[] {
  const includeItem = opts?.includeItemFields ?? false;
  const alias = opts?.itemAlias?.trim() || 'item';
  const includeDeprecated = opts?.includeDeprecated ?? false;

  const base =
    type === 'SALE'
      ? [...STORE_FIELDS, ...SALE_FIELDS]
      : type === 'RETURN'
        ? [...STORE_FIELDS, ...RETURN_FIELDS]
        : [...STORE_FIELDS, ...SHIFT_FIELDS];

  if (!includeItem || type === 'SHIFT_REPORT') return base;

  const rawItems = type === 'SALE' ? SALE_ITEM_FIELDS : RETURN_ITEM_FIELDS;
  const mappedItems = rawItems
    .filter((f) => includeDeprecated || !f.deprecated)
    .map((f) => ({
      ...f,
      path: alias === 'item' ? f.path : f.path.replace(/^item\./, `${alias}.`),
    }));

  return [...mappedItems, ...base];
}

export function findReceiptFieldLabel(path: string, type: ReceiptType): ReceiptFieldDef | null {
  const clean = path.trim();
  const normalized = clean.replace(/^[a-zA-Z_][a-zA-Z0-9_]*\./, (prefix) => {
    const root = prefix.slice(0, -1);
    if (['store', 'tx', 'return', 'shift', 'member', 'flags'].includes(root)) return prefix;
    return 'item.';
  });
  const all = getReceiptFields(type, { includeItemFields: true, includeDeprecated: true });
  return all.find((f) => f.path === clean || f.path === normalized) ?? null;
}

export interface ConditionPreset {
  id: string;
  label: string;
  expr: string;
}

export function getConditionPresets(
  type: ReceiptType,
  opts?: { includeItemFields?: boolean; itemAlias?: string },
): ConditionPreset[] {
  const alias = opts?.itemAlias?.trim() || 'item';
  const list: ConditionPreset[] = [
    { id: 'always', label: 'Selalu tampil', expr: '' },
    { id: 'no_logo', label: 'Jika logo gagal dimuat', expr: '!flags.logo_printed' },
    { id: 'has_outlet', label: 'Jika nama cabang diisi', expr: "store.outlet_name != ''" },
    { id: 'has_address', label: 'Jika alamat toko diisi', expr: "store.address != ''" },
    { id: 'has_phone', label: 'Jika telepon toko diisi', expr: "store.phone != ''" },
    { id: 'open_drawer', label: 'Jika boleh buka laci kas', expr: 'flags.open_drawer' },
  ];

  if (type === 'SALE') {
    list.push(
      { id: 'has_member', label: 'Jika ada member', expr: 'flags.has_member' },
      { id: 'has_member_points', label: 'Jika saldo poin tersedia (Desktop)', expr: 'flags.has_member_points' },
      { id: 'has_points_earned_only', label: 'Jika poin didapat (Android)', expr: '!flags.has_member_points && flags.has_points_earned' },
      { id: 'has_next_tier', label: 'Jika ada info tier berikutnya', expr: 'flags.has_next_tier' },
      { id: 'has_discount', label: 'Jika ada hemat / diskon', expr: 'flags.has_discount' },
      { id: 'has_summary_disc', label: 'Jika ada diskon ringkasan', expr: 'flags.has_any_summary_discount' },
      { id: 'has_global_disc', label: 'Jika ada diskon nota', expr: 'flags.has_global_discount' },
      { id: 'has_member_disc', label: 'Jika ada diskon tier member', expr: 'flags.has_member_discount' },
      { id: 'has_points_redeemed', label: 'Jika ada tukar poin', expr: 'flags.has_points_redeemed' },
      { id: 'has_cash', label: 'Jika ada bayar tunai', expr: 'flags.has_cash' },
      { id: 'has_qris', label: 'Jika ada bayar non-tunai / QRIS', expr: 'flags.has_qris' },
    );
  } else if (type === 'SHIFT_REPORT') {
    list.push(
      { id: 'has_kas_masuk', label: 'Jika ada kas masuk', expr: 'flags.has_kas_masuk' },
      { id: 'is_z_report', label: 'Hanya Z-Report', expr: 'flags.is_z_report' },
      { id: 'has_gudang', label: 'Jika nama gudang diisi', expr: "shift.gudang_name != ''" },
    );
  }

  if (opts?.includeItemFields && type !== 'SHIFT_REPORT') {
    list.push(
      { id: 'item_free', label: 'Hanya item gratis', expr: `${alias}.is_free` },
      { id: 'item_paid', label: 'Hanya item berbayar', expr: `!${alias}.is_free` },
    );
    if (type === 'SALE') {
      list.push(
        { id: 'item_disc', label: 'Item berbayar & ada diskon', expr: `!${alias}.is_free && ${alias}.diskon > 0` },
        { id: 'item_no_disc', label: 'Item berbayar tanpa diskon', expr: `!${alias}.is_free && ${alias}.diskon == 0` },
      );
    }
  }

  return list;
}

export const RECEIPT_TYPE_LABELS: Record<ReceiptType, string> = {
  SALE: 'Penjualan',
  RETURN: 'Retur',
  SHIFT_REPORT: 'Laporan Shift',
};

export const ELEMENT_TYPE_LABELS: Record<ReceiptElementType, string> = {
  text: 'Teks',
  lr: 'Kiri–Kanan (LR)',
  divider: 'Garis Pemisah',
  spacer: 'Spasi Baris',
  image: 'Logo / Gambar',
  qrcode: 'QR Code Native',
  qr_footer: 'Footer QR + Teks',
  cut: 'Potong Kertas',
  open_drawer: 'Buka Laci Kas',
};
