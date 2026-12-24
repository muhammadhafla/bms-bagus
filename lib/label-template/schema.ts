import { z } from 'zod';

export const LABEL_LANGUAGES = ['TSPL', 'ZPL', 'ESC-POS'] as const;
export type LabelLanguage = (typeof LABEL_LANGUAGES)[number];

export const QR_ECC_LEVELS = ['L', 'M', 'Q', 'H'] as const;
export type QrEccLevel = (typeof QR_ECC_LEVELS)[number];

export const TEXT_ALIGNS = ['left', 'center'] as const;
export type TextAlign = (typeof TEXT_ALIGNS)[number];

const finiteNumber = z.number().finite();

const textItemSchema = z
  .object({
    type: z.literal('text'),
    field: z.string().trim().min(1, 'Field wajib diisi').max(100),
    x: finiteNumber.min(-50).max(300),
    y: finiteNumber.min(-50).max(300),
    fontSize: finiteNumber.min(4).max(48).optional().default(8),
    align: z.enum(TEXT_ALIGNS).optional(),
    maxLength: z.number().int().min(1).max(200).optional(),
    maxWidth: finiteNumber.min(0).max(300).optional(),
    bold: z.boolean().optional(),
  })
  .passthrough();

const priceItemSchema = z
  .object({
    type: z.literal('price'),
    field: z.string().trim().min(1, 'Field wajib diisi').max(100).optional().default('harga_jual'),
    x: finiteNumber.min(-50).max(300),
    y: finiteNumber.min(-50).max(300),
    fontSize: finiteNumber.min(4).max(48).optional().default(12),
    prefix: z.string().max(15).optional(),
    maxLength: z.number().int().min(1).max(50).optional(),
    maxWidth: finiteNumber.min(0).max(300).optional(),
    bold: z.boolean().optional(),
  })
  .passthrough();

const qrcodeItemSchema = z
  .object({
    type: z.literal('qrcode'),
    field: z.string().trim().min(1, 'Field wajib diisi').max(100).optional().default('kode_barcode'),
    x: finiteNumber.min(-50).max(300),
    y: finiteNumber.min(-50).max(300),
    size: z.number().int().min(1).max(12).optional().default(3),
    ecc: z.enum(QR_ECC_LEVELS).optional().default('M'),
  })
  .passthrough();

const barcodeItemSchema = z
  .object({
    type: z.literal('barcode'),
    field: z.string().trim().min(1, 'Field wajib diisi').max(100).optional().default('kode_barcode'),
    x: finiteNumber.min(-50).max(300),
    y: finiteNumber.min(-50).max(300),
    height: finiteNumber.min(1).max(100).optional().default(4.375),
    width: finiteNumber.min(0).max(300).optional(),
    includeText: z.boolean().optional(),
  })
  .passthrough();

const lineItemSchema = z
  .object({
    type: z.literal('line'),
    x: finiteNumber.min(-50).max(300),
    y: finiteNumber.min(-50).max(300),
    width: finiteNumber.min(0.1).max(300),
    thickness: z.number().int().min(1).max(2000).optional().default(2),
  })
  .passthrough();

const logoItemSchema = z
  .object({
    type: z.literal('logo'),
    logoName: z
      .string()
      .trim()
      .min(1, 'Nama file logo wajib diisi')
      .max(120)
      .refine(
        (val) =>
          !val.includes('..') &&
          !val.includes('/') &&
          !val.includes('\\') &&
          !/[\x00-\x1F"]/.test(val),
        { message: 'Nama file logo mengandung karakter tidak aman' },
      ),
    x: finiteNumber.min(-50).max(300),
    y: finiteNumber.min(-50).max(300),
    width: finiteNumber.min(1).max(200),
    height: finiteNumber.min(1).max(200).optional().default(6),
  })
  .passthrough();

export const labelTemplateItemSchema = z.discriminatedUnion('type', [
  textItemSchema,
  priceItemSchema,
  qrcodeItemSchema,
  barcodeItemSchema,
  lineItemSchema,
  logoItemSchema,
]);

export type LabelTemplateItem = z.infer<typeof labelTemplateItemSchema>;

export const labelTemplateContentSchema = z
  .object({
    width_mm: finiteNumber.min(10, 'Lebar minimal 10 mm').max(300, 'Lebar maksimal 300 mm'),
    height_mm: finiteNumber.min(5, 'Tinggi minimal 5 mm').max(300, 'Tinggi maksimal 300 mm'),
    gap_mm: finiteNumber.min(0).max(50).optional(),
    columns: z.number().int().min(1).max(10).optional(),
    roll_width_mm: finiteNumber.min(10).max(300).optional(),
    label_width_mm: finiteNumber.min(5).max(300).optional(),
    col_gap_mm: finiteNumber.min(0).max(50).optional(),
    margin_x_mm: finiteNumber.min(0).max(100).optional(),
    col_offsets_mm: z.array(finiteNumber.min(0).max(300)).min(1).max(10).optional(),
    speed: finiteNumber.min(1).max(14).optional(),
    density: z.number().int().min(0).max(15).optional(),
    items: z
      .array(labelTemplateItemSchema)
      .min(1, 'Template minimal harus memiliki 1 elemen')
      .max(50, 'Maksimal 50 elemen per template'),
  })
  .passthrough();

export type LabelTemplateContent = z.infer<typeof labelTemplateContentSchema>;

const parsedContentJsonSchema = z.union([labelTemplateContentSchema, z.string().min(1)]).transform(
  (value, ctx): LabelTemplateContent => {
    let rawObj: unknown = value;
    if (typeof value === 'string') {
      try {
        rawObj = JSON.parse(value);
      } catch {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Format JSON tidak valid' });
        return z.NEVER;
      }
    }
    const parsed = labelTemplateContentSchema.safeParse(rawObj);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      const pathStr = first?.path?.length ? `${first.path.join('.')}: ` : '';
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${pathStr}${first?.message || 'Struktur template tidak valid'}`,
      });
      return z.NEVER;
    }
    return parsed.data;
  },
);

export const labelTemplateBodySchema = z.object({
  name: z.string().trim().min(1, 'Nama template wajib diisi').max(150),
  language: z.string().trim().min(1, 'Bahasa printer wajib diisi').max(30),
  content_json: parsedContentJsonSchema,
  active: z.boolean().optional().default(true),
});

export type LabelTemplateBody = z.infer<typeof labelTemplateBodySchema>;

export function parseTemplateContent(raw: unknown): {
  data: LabelTemplateContent | null;
  error: string | null;
} {
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return { data: null, error: 'Format JSON tidak valid' };
    }
  }
  const result = labelTemplateContentSchema.safeParse(obj);
  if (!result.success) {
    const first = result.error.issues[0];
    const pathStr = first?.path?.length ? `${first.path.join('.')}: ` : '';
    return {
      data: null,
      error: `${pathStr}${first?.message || 'Struktur template tidak valid'}`,
    };
  }
  return { data: result.data, error: null };
}

export interface LabelSampleItem {
  nama_barang: string;
  harga_jual: string;
  kode_barcode: string;
}

export const SAMPLE_DATA_PRESETS: Array<{
  id: string;
  label: string;
  item: LabelSampleItem;
}> = [
  {
    id: 'standard',
    label: 'Standar',
    item: {
      nama_barang: 'Kopi Susu 250ml',
      harga_jual: '15.000',
      kode_barcode: 'UM-CY38998W',
    },
  },
  {
    id: 'sku18',
    label: 'SKU 18 char',
    item: {
      nama_barang: 'Sabun Cuci Piring',
      harga_jual: '24.500',
      kode_barcode: 'AUTO-MSORKP84-7MUV',
    },
  },
  {
    id: 'stress',
    label: 'Stress Rp Jutaan',
    item: {
      nama_barang: 'Sendal Karet Dewasa Navy Size 42',
      harga_jual: '1.250.000',
      kode_barcode: 'AUTO-178246500929641',
    },
  },
  {
    id: 'promo',
    label: 'Promo',
    item: {
      nama_barang: 'Keripik Pedas 100g',
      harga_jual: '9.500',
      kode_barcode: '8990001112223',
    },
  },
];

export const TEMPLATE_PRESETS: Array<{
  id: string;
  label: string;
  description: string;
  content: LabelTemplateContent;
}> = [
  {
    id: 'label-harga-33x15',
    label: 'Label Harga 33.7×15 (3 kol)',
    description: 'Standar produksi: nama penuh, harga auto-scale, logo BAGUS_LABEL.bmp, QR ECC M.',
    content: {
      width_mm: 33.7,
      height_mm: 15,
      gap_mm: 2,
      columns: 3,
      items: [
        {
          type: 'text',
          field: 'nama_barang',
          x: 16.85,
          y: 0.75,
          align: 'center',
          fontSize: 8,
          maxLength: 21,
          maxWidth: 32,
        },
        {
          type: 'price',
          field: 'harga_jual',
          x: 11.5,
          y: 4.5,
          fontSize: 12,
          maxWidth: 21,
        },
        {
          type: 'logo',
          logoName: 'BAGUS_LABEL.bmp',
          x: 2.5,
          y: 9.25,
          width: 18,
          height: 4.5,
        },
        {
          type: 'qrcode',
          field: 'kode_barcode',
          x: 23,
          y: 4.5,
          size: 3,
          ecc: 'M',
        },
      ],
    },
  },
  {
    id: 'label-kecil-2qr',
    label: 'Label Kecil 2 QR Belah 33.7×15',
    description: '2 sisi simetris dengan garis potong x=16.75 mm, prefix "Rp" tanpa spasi.',
    content: {
      width_mm: 33.7,
      height_mm: 15,
      gap_mm: 2,
      columns: 3,
      items: [
        {
          type: 'price',
          field: 'harga_jual',
          x: 8.375,
          y: 1,
          fontSize: 8,
          prefix: 'Rp',
          maxWidth: 15.2,
        },
        {
          type: 'qrcode',
          field: 'kode_barcode',
          x: 3.7,
          y: 4.5,
          size: 3,
          ecc: 'M',
        },
        {
          type: 'line',
          x: 16.75,
          y: 0,
          width: 0.25,
          thickness: 120,
        },
        {
          type: 'price',
          field: 'harga_jual',
          x: 25.375,
          y: 1,
          fontSize: 8,
          prefix: 'Rp',
          maxWidth: 15.2,
        },
        {
          type: 'qrcode',
          field: 'kode_barcode',
          x: 20.7,
          y: 4.5,
          size: 3,
          ecc: 'M',
        },
      ],
    },
  },
  {
    id: 'label-40x30-1col',
    label: 'Label 40×30 (1 kol)',
    description: 'Ukuran label tunggal lebih besar dengan barcode 1D Code128.',
    content: {
      width_mm: 40,
      height_mm: 30,
      gap_mm: 2,
      columns: 1,
      items: [
        {
          type: 'text',
          field: 'nama_barang',
          x: 20,
          y: 2,
          align: 'center',
          fontSize: 8,
          maxLength: 24,
          maxWidth: 36,
        },
        {
          type: 'price',
          field: 'harga_jual',
          x: 20,
          y: 8,
          fontSize: 16,
          maxWidth: 36,
        },
        {
          type: 'barcode',
          field: 'kode_barcode',
          x: 4,
          y: 17,
          height: 8,
        },
      ],
    },
  },
];

export const DEFAULT_TEMPLATE_CONTENT: LabelTemplateContent = TEMPLATE_PRESETS[0].content;

export function createDefaultItem(type: LabelTemplateItem['type']): LabelTemplateItem {
  switch (type) {
    case 'text':
      return {
        type: 'text',
        field: 'nama_barang',
        x: 2,
        y: 1,
        fontSize: 8,
        maxLength: 21,
      };
    case 'price':
      return {
        type: 'price',
        field: 'harga_jual',
        x: 11.5,
        y: 4.5,
        fontSize: 12,
        maxWidth: 21,
      };
    case 'qrcode':
      return {
        type: 'qrcode',
        field: 'kode_barcode',
        x: 23,
        y: 4.5,
        size: 3,
        ecc: 'M',
      };
    case 'barcode':
      return {
        type: 'barcode',
        field: 'kode_barcode',
        x: 2,
        y: 8,
        height: 4.5,
      };
    case 'line':
      return {
        type: 'line',
        x: 16.75,
        y: 0,
        width: 0.25,
        thickness: 120,
      };
    case 'logo':
      return {
        type: 'logo',
        logoName: 'BAGUS_LABEL.bmp',
        x: 2.5,
        y: 9.25,
        width: 18,
        height: 4.5,
      };
  }
}
