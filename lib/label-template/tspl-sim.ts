import bwipjs from 'bwip-js';
import type {
  LabelSampleItem,
  LabelTemplateContent,
  LabelTemplateItem,
  QrEccLevel,
} from './schema';

/** Fixed 203 DPI resolution matching BMSPOS.Core/Services/TemplateRenderer.cs */
export const DOTS_PER_MM = 8;

export type TsplFontId = '1' | '2' | '3' | '4';

export interface TsplFontMetrics {
  id: TsplFontId;
  charWidthDots: number;
  charHeightDots: number;
}

const FONT_METRICS_MAP: Record<TsplFontId, TsplFontMetrics> = {
  '1': { id: '1', charWidthDots: 8, charHeightDots: 12 },
  '2': { id: '2', charWidthDots: 12, charHeightDots: 20 },
  '3': { id: '3', charWidthDots: 16, charHeightDots: 24 },
  '4': { id: '4', charWidthDots: 24, charHeightDots: 32 },
};

export function getFontMetrics(fontId: TsplFontId): TsplFontMetrics {
  return FONT_METRICS_MAP[fontId];
}

export function mapFontSizeToTsplFont(fontSizeRaw: number | undefined): TsplFontId {
  const size = Math.round(fontSizeRaw ?? 8);
  if (size >= 16) return '4';
  if (size >= 12) return '3';
  if (size <= 6) return '1';
  return '2';
}

export function stepDownFont(fontId: TsplFontId): TsplFontId {
  switch (fontId) {
    case '4':
      return '3';
    case '3':
      return '2';
    case '2':
      return '1';
    default:
      return '1';
  }
}

export function fitFontForWidth(
  initialFont: TsplFontId,
  textLength: number,
  maxWidthDots: number,
): TsplFontId {
  if (maxWidthDots <= 0 || textLength <= 0) return initialFont;
  let font: TsplFontId = initialFont;
  while (font !== '1' && textLength * getFontMetrics(font).charWidthDots > maxWidthDots) {
    font = stepDownFont(font);
  }
  return font;
}

export function sanitizeTsplString(input: string | null | undefined): string {
  if (!input) return '';
  let out = '';
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    const code = ch.charCodeAt(0);
    if (code < 0x20) continue;
    if (ch === '"') {
      out += "'";
      continue;
    }
    if (ch === '\\') continue;
    out += ch;
  }
  return out;
}

export function sanitizeQrEcc(ecc: string | undefined): QrEccLevel {
  const upper = (ecc ?? '').trim().toUpperCase();
  if (upper === 'L' || upper === 'M' || upper === 'Q' || upper === 'H') {
    return upper;
  }
  return 'M';
}

function formatMm(mm: number): string {
  return Number(mm.toFixed(2)).toString();
}

export interface LabelPageSettings {
  rollWidthMm: number;
  labelWidthMm: number;
  heightMm: number;
  gapMm: number;
  speed: number;
  density: number;
  colOffsetsDots: number[];
  usesDefaultThreeColOffsets: boolean;
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

/** 1:1 port of TemplateRenderer.ParsePageSettings */
export function parsePageSettings(content: LabelTemplateContent): LabelPageSettings {
  const heightMm = Math.max(5, content.height_mm ?? 15);
  const gapMm = Math.max(0, content.gap_mm ?? 2);
  const speed = clamp(content.speed ?? 4, 1, 14);
  const density = clamp(Math.round(content.density ?? 8), 0, 15);

  const explicitOffsets =
    content.col_offsets_mm && content.col_offsets_mm.length > 0
      ? content.col_offsets_mm.map((mm) => Math.max(0, Math.round(mm * DOTS_PER_MM)))
      : null;

  const columns = explicitOffsets
    ? clamp(Math.round(content.columns ?? explicitOffsets.length), 1, explicitOffsets.length)
    : clamp(Math.round(content.columns ?? 3), 1, 10);

  let rollWidthMm: number;
  if (content.roll_width_mm != null) {
    rollWidthMm = Math.max(10, content.roll_width_mm);
  } else if (content.width_mm != null) {
    const w = Math.max(10, content.width_mm);
    rollWidthMm = columns === 1 || w > 50 ? w : 108;
  } else {
    rollWidthMm = 108;
  }

  const defaultLabelWidth =
    content.width_mm != null && content.width_mm <= 50 ? content.width_mm : 33.7;
  const labelWidthMm = Math.max(5, content.label_width_mm ?? defaultLabelWidth);

  let colOffsetsDots: number[];
  let usesDefaultThreeColOffsets = false;

  if (explicitOffsets) {
    colOffsetsDots = explicitOffsets.slice(0, columns);
  } else if (
    columns === 3 &&
    Math.abs(rollWidthMm - 108) < 0.01 &&
    content.label_width_mm == null &&
    content.col_gap_mm == null
  ) {
    colOffsetsDots = [16, 293, 570];
    usesDefaultThreeColOffsets = true;
  } else if (columns === 1) {
    const leftMarginDots = Math.max(0, Math.round((content.margin_x_mm ?? 0) * DOTS_PER_MM));
    colOffsetsDots = [leftMarginDots];
  } else {
    const colGapMm = Math.max(0, content.col_gap_mm ?? 1);
    const totalUsedMm = columns * labelWidthMm + (columns - 1) * colGapMm;
    const startXMm =
      content.margin_x_mm != null
        ? Math.max(0, content.margin_x_mm)
        : Math.max(0, (rollWidthMm - totalUsedMm) / 2);
    const strideMm = labelWidthMm + colGapMm;
    colOffsetsDots = Array.from({ length: columns }, (_, c) =>
      Math.round((startXMm + c * strideMm) * DOTS_PER_MM),
    );
  }

  return {
    rollWidthMm,
    labelWidthMm,
    heightMm,
    gapMm,
    speed,
    density,
    colOffsetsDots,
    usesDefaultThreeColOffsets,
  };
}

export interface QrMatrix {
  modules: number;
  version: number;
  ecc: QrEccLevel;
  pixs: number[];
  forcedByteMode: boolean;
}

const qrCache = new Map<string, QrMatrix>();

export function buildQrMatrix(
  text: string,
  ecc: QrEccLevel = 'M',
  forceByteMode = false,
): QrMatrix | null {
  const safeText = (text || '12345678').trim() || '12345678';
  // Pure byte-mode worst-case simulation: prevent bwip-js from applying numeric/alnum compression
  const encodedText = forceByteMode ? 'a'.repeat(Math.max(1, safeText.length)) : safeText;
  const cacheKey = `${ecc}|${forceByteMode ? 'B' : 'A'}|${encodedText}`;
  const cached = qrCache.get(cacheKey);
  if (cached) return cached;

  try {
    const raw = bwipjs.raw('qrcode', encodedText, `eclevel=${ecc}`);
    const first = raw?.[0];
    if (!first || !('pixs' in first) || !first.pixx || !first.pixy) {
      return null;
    }
    const modules = first.pixx;
    const version = Math.max(1, Math.round((modules - 17) / 4));
    const matrix: QrMatrix = {
      modules,
      version,
      ecc,
      pixs: first.pixs,
      forcedByteMode: forceByteMode,
    };
    if (qrCache.size >= 120) {
      qrCache.clear();
    }
    qrCache.set(cacheKey, matrix);
    return matrix;
  } catch {
    return null;
  }
}

export function buildCode128Bars(text: string): { sbs: number[]; totalModules: number } | null {
  const safeText = (text || '12345678').trim() || '12345678';
  try {
    const raw = bwipjs.raw('code128', safeText, '');
    const first = raw?.[0];
    if (!first || !('sbs' in first) || !first.sbs.length) return null;
    const totalModules = first.sbs.reduce((acc, w) => acc + w, 0);
    return { sbs: first.sbs, totalModules };
  } catch {
    return null;
  }
}

export function getSampleFieldValue(sample: LabelSampleItem, fieldName: string): string | null {
  const clean = fieldName.replace(/_/g, '').toLowerCase();
  if (clean === 'namabarang' || clean === 'name') return sample.nama_barang;
  if (clean === 'hargajual' || clean === 'price') return sample.harga_jual;
  if (clean === 'kodebarcode' || clean === 'barcode') return sample.kode_barcode;
  return null;
}

export type LayoutWarningKind =
  | 'out_of_bounds'
  | 'overlap'
  | 'cut_line_cross'
  | 'qr_byte_mode_risk'
  | 'sanitized_chars';

export interface LayoutWarning {
  kind: LayoutWarningKind;
  itemIndex: number;
  otherIndex?: number;
  colIndex: number;
  message: string;
}

export interface SimulatedQrInfo {
  version: number;
  modules: number;
  ecc: QrEccLevel;
  sizeDots: number;
  sizeMm: number;
  marginBottomMm: number;
  marginRightMm: number;
  forcedByteMode: boolean;
  matrix: QrMatrix | null;
}

export interface SimulatedItem {
  index: number;
  type: LabelTemplateItem['type'];
  xDots: number;
  yDots: number;
  widthDots: number;
  heightDots: number;
  value: string;
  rawValue: string;
  wasSanitized: boolean;
  initialFont?: TsplFontId;
  effectiveFont?: TsplFontId;
  downscaled?: boolean;
  fontMetrics?: TsplFontMetrics;
  qrInfo?: SimulatedQrInfo;
  barcodeModules?: { sbs: number[]; totalModules: number } | null;
  logoName?: string;
  isRasterLogo?: boolean;
  isVerticalCutLine?: boolean;
  hasWarning: boolean;
  warningKinds: LayoutWarningKind[];
}

export interface LabelSimulationResult {
  page: LabelPageSettings;
  labelWidthDots: number;
  labelHeightDots: number;
  columns: Array<{
    colIndex: number;
    baseXDots: number;
    sample: LabelSampleItem;
    items: SimulatedItem[];
  }>;
  warnings: LayoutWarning[];
  tsplCommands: string;
}

function rectsOverlap(
  a: { xDots: number; yDots: number; widthDots: number; heightDots: number },
  b: { xDots: number; yDots: number; widthDots: number; heightDots: number },
  toleranceDots = 0,
): boolean {
  const ax1 = a.xDots + toleranceDots;
  const ay1 = a.yDots + toleranceDots;
  const ax2 = a.xDots + a.widthDots - toleranceDots;
  const ay2 = a.yDots + a.heightDots - toleranceDots;
  const bx1 = b.xDots + toleranceDots;
  const by1 = b.yDots + toleranceDots;
  const bx2 = b.xDots + b.widthDots - toleranceDots;
  const by2 = b.yDots + b.heightDots - toleranceDots;
  return ax1 < bx2 && ax2 > bx1 && ay1 < by2 && ay2 > by1;
}

function resolveItemValue(
  item: LabelTemplateItem,
  sample: LabelSampleItem,
): { raw: string; sanitized: string; wasSanitized: boolean } {
  if (item.type === 'line') {
    return { raw: '', sanitized: '', wasSanitized: false };
  }
  if (item.type === 'logo') {
    const raw = item.logoName;
    const sanitized = sanitizeTsplString(raw);
    return { raw, sanitized, wasSanitized: raw !== sanitized };
  }

  const field = item.field ?? '';
  const isLiteral = field.length >= 2 && field.startsWith('"') && field.endsWith('"');
  const sanitizedHargaDigits = (sample.harga_jual ?? '0').replace(/[^0-9.,]/g, '');
  const fieldClean = field.replace(/_/g, '').toLowerCase();
  const isHargaField = fieldClean === 'hargajual' || fieldClean === 'price';
  const isBarcodeField = fieldClean === 'kodebarcode' || fieldClean === 'barcode';
  const isNamaField = fieldClean === 'namabarang' || fieldClean === 'name';

  let value = '';
  if (isLiteral) {
    value = field.slice(1, -1);
  } else if (item.type === 'price' || isHargaField) {
    const hasCustomPrefix = item.type === 'price' && Object.prototype.hasOwnProperty.call(item, 'prefix') && item.prefix !== undefined;
    const prefix = hasCustomPrefix ? item.prefix! : 'Rp ';
    value = `${prefix}${sanitizedHargaDigits}`;
  } else if (isBarcodeField) {
    value = sample.kode_barcode ?? '';
  } else if (isNamaField) {
    value = sample.nama_barang ?? '';
  } else {
    value = getSampleFieldValue(sample, field) ?? '';
  }

  if (
    (item.type === 'text' || item.type === 'price') &&
    item.maxLength != null &&
    item.maxLength >= 0 &&
    value.length > item.maxLength
  ) {
    value = value.slice(0, item.maxLength);
  }

  const sanitized = sanitizeTsplString(value);
  return { raw: value, sanitized, wasSanitized: value !== sanitized };
}

export interface SimulateOptions {
  forceQrByteMode?: boolean;
  /** Number of columns to simulate (defaults to page.colOffsetsDots.length) */
  simulateColumns?: number;
}

export function simulateLabelLayout(
  content: LabelTemplateContent,
  samples: LabelSampleItem[],
  options: SimulateOptions = {},
): LabelSimulationResult {
  const page = parsePageSettings(content);
  const labelWidthDots = Math.round(page.labelWidthMm * DOTS_PER_MM);
  const labelHeightDots = Math.round(page.heightMm * DOTS_PER_MM);
  const forceByte = Boolean(options.forceQrByteMode);
  const colCount = Math.min(
    page.colOffsetsDots.length,
    Math.max(1, options.simulateColumns ?? page.colOffsetsDots.length),
  );

  const lines: string[] = [
    `SIZE ${formatMm(page.rollWidthMm)} mm, ${formatMm(page.heightMm)} mm`,
    `GAP ${formatMm(page.gapMm)} mm, 0 mm`,
    'REFERENCE 0,0',
    `SPEED ${page.speed.toFixed(1)}`,
    `DENSITY ${page.density}`,
    'SET PEEL OFF',
    'SET CUTTER OFF',
    'SET TEAR ON',
    'DIRECTION 1,0',
    'SHIFT 0',
    'OFFSET 0 mm',
    'CLS',
  ];

  const warnings: LayoutWarning[] = [];
  const columns: LabelSimulationResult['columns'] = [];

  for (let colIndex = 0; colIndex < colCount; colIndex += 1) {
    const baseXDots = page.colOffsetsDots[colIndex];
    const sample = samples[colIndex % samples.length];
    const simItems: SimulatedItem[] = [];

    content.items.forEach((item, index) => {
      const originXDots = Math.round(item.x * DOTS_PER_MM);
      const originYDots = Math.round(item.y * DOTS_PER_MM);
      const { raw, sanitized, wasSanitized } = resolveItemValue(item, sample);

      if (wasSanitized && item.type !== 'line' && item.type !== 'logo') {
        warnings.push({
          kind: 'sanitized_chars',
          itemIndex: index,
          colIndex,
          message: `Kol ${colIndex + 1} · #${index + 1} (${item.type}): karakter khusus disanitasi untuk TSPL (" → ', \\ dihapus).`,
        });
      }

      if (item.type === 'text') {
        const initialFont = mapFontSizeToTsplFont(item.fontSize);
        const maxWidthDots = Math.round((item.maxWidth ?? 0) * DOTS_PER_MM);
        const effectiveFont = fitFontForWidth(initialFont, sanitized.length, maxWidthDots);
        const metrics = getFontMetrics(effectiveFont);
        const textWidthDots = sanitized.length * metrics.charWidthDots;
        let localX = originXDots;
        if (item.align === 'center') {
          localX = originXDots - Math.floor(textWidthDots / 2);
          if (maxWidthDots > 0) {
            const minLocalX = Math.max(0, originXDots - Math.floor(maxWidthDots / 2));
            localX = Math.max(minLocalX, localX);
          }
          localX = Math.max(0, localX);
        }
        lines.push(`TEXT ${baseXDots + localX},${originYDots},"${effectiveFont}",0,1,1,"${sanitized}"`);
        simItems.push({
          index,
          type: 'text',
          xDots: localX,
          yDots: originYDots,
          widthDots: textWidthDots,
          heightDots: metrics.charHeightDots,
          value: sanitized,
          rawValue: raw,
          wasSanitized,
          initialFont,
          effectiveFont,
          downscaled: effectiveFont !== initialFont,
          fontMetrics: metrics,
          hasWarning: false,
          warningKinds: [],
        });
      } else if (item.type === 'price') {
        const initialFont = mapFontSizeToTsplFont(item.fontSize);
        const maxWidthDots = Math.round((item.maxWidth ?? 0) * DOTS_PER_MM);
        const effectiveFont = fitFontForWidth(initialFont, sanitized.length, maxWidthDots);
        const metrics = getFontMetrics(effectiveFont);
        const textWidthDots = sanitized.length * metrics.charWidthDots;
        let localX = originXDots - Math.floor(textWidthDots / 2);
        if (maxWidthDots > 0) {
          const minLocalX = Math.max(0, originXDots - Math.floor(maxWidthDots / 2));
          localX = Math.max(minLocalX, localX);
        }
        localX = Math.max(0, localX);
        lines.push(`TEXT ${baseXDots + localX},${originYDots},"${effectiveFont}",0,1,1,"${sanitized}"`);
        simItems.push({
          index,
          type: 'price',
          xDots: localX,
          yDots: originYDots,
          widthDots: textWidthDots,
          heightDots: metrics.charHeightDots,
          value: sanitized,
          rawValue: raw,
          wasSanitized,
          initialFont,
          effectiveFont,
          downscaled: effectiveFont !== initialFont,
          fontMetrics: metrics,
          hasWarning: false,
          warningKinds: [],
        });
      } else if (item.type === 'qrcode') {
        const ecc = sanitizeQrEcc(item.ecc);
        const qrSize = Math.max(1, Math.round(item.size ?? 3));
        const matrix = buildQrMatrix(sanitized, ecc, forceByte);
        const modules = matrix?.modules ?? 21;
        const sizeDots = modules * qrSize;
        const sizeMm = sizeDots / DOTS_PER_MM;
        const marginBottomMm = (labelHeightDots - (originYDots + sizeDots)) / DOTS_PER_MM;
        const marginRightMm = (labelWidthDots - (originXDots + sizeDots)) / DOTS_PER_MM;

        lines.push(`QRCODE ${baseXDots + originXDots},${originYDots},${ecc},${qrSize},A,0,"${sanitized}"`);

        if (!forceByte && marginBottomMm >= 0 && marginRightMm >= 0) {
          const byteMatrix = buildQrMatrix(sanitized, ecc, true);
          if (byteMatrix && byteMatrix.modules > modules) {
            const byteDots = byteMatrix.modules * qrSize;
            const byteBottom = (labelHeightDots - (originYDots + byteDots)) / DOTS_PER_MM;
            const byteRight = (labelWidthDots - (originXDots + byteDots)) / DOTS_PER_MM;
            if (byteBottom < 0 || byteRight < 0) {
              warnings.push({
                kind: 'qr_byte_mode_risk',
                itemIndex: index,
                colIndex,
                message: `Kol ${colIndex + 1} · QR #${index + 1}: aman di Alnum (V${matrix?.version ?? 1}), tapi berisiko overflow di Byte-mode (V${byteMatrix.version}, ${byteMatrix.modules}×${byteMatrix.modules} = ${(byteDots / DOTS_PER_MM).toFixed(2)} mm).`,
              });
            }
          }
        }

        simItems.push({
          index,
          type: 'qrcode',
          xDots: originXDots,
          yDots: originYDots,
          widthDots: sizeDots,
          heightDots: sizeDots,
          value: sanitized,
          rawValue: raw,
          wasSanitized,
          qrInfo: {
            version: matrix?.version ?? 1,
            modules,
            ecc,
            sizeDots,
            sizeMm,
            marginBottomMm,
            marginRightMm,
            forcedByteMode: forceByte,
            matrix,
          },
          hasWarning: false,
          warningKinds: [],
        });
      } else if (item.type === 'barcode') {
        const barHeightDots = Math.max(1, Math.round((item.height ?? 35 / 8) * DOTS_PER_MM));
        const barcodeModules = buildCode128Bars(sanitized);
        // TemplateRenderer.cs hardcodes narrow=2, wide=2 for Code128
        const widthDots = barcodeModules ? barcodeModules.totalModules * 2 : 120;
        lines.push(`BARCODE ${baseXDots + originXDots},${originYDots},"128",${barHeightDots},0,0,2,2,"${sanitized}"`);
        simItems.push({
          index,
          type: 'barcode',
          xDots: originXDots,
          yDots: originYDots,
          widthDots,
          heightDots: barHeightDots,
          value: sanitized,
          rawValue: raw,
          wasSanitized,
          barcodeModules,
          hasWarning: false,
          warningKinds: [],
        });
      } else if (item.type === 'line') {
        const widthDots = Math.max(1, Math.round((item.width ?? 33) * DOTS_PER_MM));
        const thicknessDots = Math.max(1, Math.round(item.thickness ?? 2));
        const isVerticalCutLine = thicknessDots >= labelHeightDots * 0.5 && widthDots <= 8;
        lines.push(`BAR ${baseXDots + originXDots},${originYDots},${widthDots},${thicknessDots}`);
        simItems.push({
          index,
          type: 'line',
          xDots: originXDots,
          yDots: originYDots,
          widthDots,
          heightDots: thicknessDots,
          value: '',
          rawValue: '',
          wasSanitized: false,
          isVerticalCutLine,
          hasWarning: false,
          warningKinds: [],
        });
      } else if (item.type === 'logo') {
        const widthDots = Math.max(1, Math.round(Math.max(1, item.width ?? 16) * DOTS_PER_MM));
        const heightDots = Math.max(1, Math.round(Math.max(1, item.height ?? 6) * DOTS_PER_MM));
        const widthBytes = Math.ceil(widthDots / 8);
        const lower = sanitized.toLowerCase();
        const isRasterLogo =
          lower.endsWith('.bmp') ||
          lower.endsWith('.png') ||
          lower.endsWith('.jpg') ||
          lower.endsWith('.jpeg');
        if (isRasterLogo) {
          lines.push(`BITMAP ${baseXDots + originXDots},${originYDots},${widthBytes},${heightDots},0,<${sanitized}>`);
        } else {
          lines.push(`PUTPCX ${baseXDots + originXDots},${originYDots},"${sanitized}"`);
        }
        simItems.push({
          index,
          type: 'logo',
          xDots: originXDots,
          yDots: originYDots,
          widthDots,
          heightDots,
          value: sanitized,
          rawValue: raw,
          wasSanitized,
          logoName: sanitized,
          isRasterLogo,
          hasWarning: false,
          warningKinds: [],
        });
      }
    });

    // Diagnostics: out-of-bounds
    for (const item of simItems) {
      const overRight = item.xDots + item.widthDots - labelWidthDots;
      const overBottom = item.yDots + item.heightDots - labelHeightDots;
      const overLeft = item.xDots < 0 ? Math.abs(item.xDots) : 0;
      const overTop = item.yDots < 0 ? Math.abs(item.yDots) : 0;

      if (overRight > 0 || overBottom > 0 || overLeft > 0 || overTop > 0) {
        const parts: string[] = [];
        if (overRight > 0) parts.push(`kanan +${(overRight / DOTS_PER_MM).toFixed(2)} mm (${overRight} dot)`);
        if (overBottom > 0) parts.push(`bawah +${(overBottom / DOTS_PER_MM).toFixed(2)} mm (${overBottom} dot)`);
        if (overLeft > 0) parts.push(`kiri -${(overLeft / DOTS_PER_MM).toFixed(2)} mm`);
        if (overTop > 0) parts.push(`atas -${(overTop / DOTS_PER_MM).toFixed(2)} mm`);

        warnings.push({
          kind: 'out_of_bounds',
          itemIndex: item.index,
          colIndex,
          message: `Kol ${colIndex + 1} · #${item.index + 1} (${item.type}) keluar batas: ${parts.join(', ')}.`,
        });
      }
    }

    // Diagnostics: overlaps & cut-line crossings
    const cutLines = simItems.filter((i) => i.isVerticalCutLine);
    for (let i = 0; i < simItems.length; i += 1) {
      const a = simItems[i];
      if (a.type === 'line') continue;

      for (const cl of cutLines) {
        if (rectsOverlap(a, cl, 0)) {
          warnings.push({
            kind: 'cut_line_cross',
            itemIndex: a.index,
            otherIndex: cl.index,
            colIndex,
            message: `Kol ${colIndex + 1} · #${a.index + 1} (${a.type}) melewati garis potong #${cl.index + 1}.`,
          });
        }
      }

      for (let j = i + 1; j < simItems.length; j += 1) {
        const b = simItems[j];
        if (b.type === 'line') continue;
        if (rectsOverlap(a, b, 1)) {
          warnings.push({
            kind: 'overlap',
            itemIndex: a.index,
            otherIndex: b.index,
            colIndex,
            message: `Kol ${colIndex + 1} · #${a.index + 1} (${a.type}) bertabrakan dengan #${b.index + 1} (${b.type}).`,
          });
        }
      }
    }

    for (const w of warnings) {
      if (w.colIndex !== colIndex) continue;
      const target = simItems.find((it) => it.index === w.itemIndex);
      if (target) {
        target.hasWarning = true;
        if (!target.warningKinds.includes(w.kind)) {
          target.warningKinds.push(w.kind);
        }
      }
      if (w.otherIndex != null && w.kind === 'overlap') {
        const other = simItems.find((it) => it.index === w.otherIndex);
        if (other) {
          other.hasWarning = true;
          if (!other.warningKinds.includes(w.kind)) {
            other.warningKinds.push(w.kind);
          }
        }
      }
    }

    columns.push({
      colIndex,
      baseXDots,
      sample,
      items: simItems,
    });
  }

  lines.push('PRINT 1,1');

  return {
    page,
    labelWidthDots,
    labelHeightDots,
    columns,
    warnings,
    tsplCommands: lines.join('\n'),
  };
}
