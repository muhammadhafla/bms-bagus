import { describe, it, expect } from 'vitest';
import {
  TEMPLATE_PRESETS,
  SAMPLE_DATA_PRESETS,
  labelTemplateBodySchema,
  parseTemplateContent,
} from './schema';
import {
  parsePageSettings,
  simulateLabelLayout,
  fitFontForWidth,
  sanitizeTsplString,
} from './tspl-sim';
import { sanitizeLogoFilename } from './logos';

describe('label-template schema & TSPL 1:1 simulator', () => {
  const labelHarga = TEMPLATE_PRESETS[0].content;
  const labelKecil = TEMPLATE_PRESETS[1].content;
  const stressSample = SAMPLE_DATA_PRESETS.find((p) => p.id === 'stress')!.item;

  it('accepts both live production templates and rejects legacy invalid schemas', () => {
    expect(parseTemplateContent(labelHarga).error).toBeNull();
    expect(parseTemplateContent(labelKecil).error).toBeNull();
    expect(parseTemplateContent(JSON.stringify(labelHarga)).error).toBeNull();

    expect(parseTemplateContent({ width: 40 }).error).toBeTruthy();
    expect(parseTemplateContent('{}').error).toBeTruthy();
    expect(
      parseTemplateContent({ width_mm: 33.7, height_mm: 15, items: [] }).error,
    ).toBeTruthy();

    const unsafeLogo = labelTemplateBodySchema.safeParse({
      name: 'Evil Logo',
      language: 'TSPL',
      content_json: {
        width_mm: 33.7,
        height_mm: 15,
        items: [{ type: 'logo', logoName: '../secret.bmp', x: 1, y: 1, width: 10 }],
      },
    });
    expect(unsafeLogo.success).toBe(false);
  });

  it('matches TemplateRenderer.ParsePageSettings for 3-col 108mm roll', () => {
    const page = parsePageSettings(labelHarga);
    expect(page.rollWidthMm).toBe(108);
    expect(page.heightMm).toBe(15);
    expect(page.gapMm).toBe(2);
    expect(page.colOffsetsDots).toEqual([16, 293, 570]);
    expect(page.usesDefaultThreeColOffsets).toBe(true);
  });

  it('simulates label harga stress test with zero overflow and font 3->2 downscale', () => {
    const sim = simulateLabelLayout(labelHarga, [stressSample], { simulateColumns: 1 });
    const col0 = sim.columns[0];

    const priceItem = col0.items.find((i) => i.type === 'price')!;
    expect(priceItem.value).toBe('Rp 1.250.000');
    expect(priceItem.initialFont).toBe('3');
    expect(priceItem.effectiveFont).toBe('2');
    expect(priceItem.downscaled).toBe(true);

    const qrItem = col0.items.find((i) => i.type === 'qrcode')!;
    expect(qrItem.qrInfo?.ecc).toBe('M');
    expect(qrItem.qrInfo?.modules).toBe(21);
    expect(qrItem.qrInfo?.version).toBe(1);
    expect(qrItem.qrInfo?.marginBottomMm).toBeCloseTo(2.625, 2);
    expect(qrItem.qrInfo?.marginRightMm).toBeCloseTo(2.875, 2);

    const blockingWarnings = sim.warnings.filter(
      (w) => w.kind === 'out_of_bounds' || w.kind === 'overlap' || w.kind === 'cut_line_cross',
    );
    expect(blockingWarnings).toEqual([]);
    expect(sim.tsplCommands).toContain('SIZE 108 mm, 15 mm');
    expect(sim.tsplCommands).toContain('GAP 2 mm, 0 mm');
    expect(sim.tsplCommands).toContain('QRCODE 200,36,M,3,A,0,"AUTO-178246500929641"');
  });

  it('simulates Label Kecil 2 QR Belah symmetrically with Rp compact prefix', () => {
    const sim = simulateLabelLayout(labelKecil, [stressSample], { simulateColumns: 1 });
    const col0 = sim.columns[0];

    const prices = col0.items.filter((i) => i.type === 'price');
    expect(prices).toHaveLength(2);
    expect(prices[0].value).toBe('Rp1.250.000');
    expect(prices[0].effectiveFont).toBe('1');
    expect(prices[0].downscaled).toBe(true);

    const blockingWarnings = sim.warnings.filter(
      (w) => w.kind === 'out_of_bounds' || w.kind === 'overlap' || w.kind === 'cut_line_cross',
    );
    expect(blockingWarnings).toEqual([]);
    expect(sim.tsplCommands).toContain('BAR 150,0,2,120');
  });

  it('detects QR overflow when shifted past 15 mm height and in byte-mode worst-case', () => {
    const overflowTemplate = {
      ...labelHarga,
      items: [
        {
          type: 'qrcode' as const,
          field: 'kode_barcode',
          x: 23,
          y: 10,
          size: 3,
          ecc: 'M' as const,
        },
      ],
    };
    const sim = simulateLabelLayout(overflowTemplate, [stressSample], { simulateColumns: 1 });
    expect(sim.warnings.some((w) => w.kind === 'out_of_bounds')).toBe(true);

    const byteSim = simulateLabelLayout(labelHarga, [stressSample], {
      simulateColumns: 1,
      forceQrByteMode: true,
    });
    const qrByte = byteSim.columns[0].items.find((i) => i.type === 'qrcode')!;
    expect(qrByte.qrInfo?.modules).toBe(25);
    expect(qrByte.qrInfo?.version).toBe(2);
    expect(qrByte.qrInfo?.marginBottomMm).toBeCloseTo(1.125, 2);
  });

  it('matches TSPL string sanitization, font stepping, and logo filename sanitizer', () => {
    expect(sanitizeTsplString('Teh "Special" \\250ml\r\n')).toBe("Teh 'Special' 250ml");
    expect(fitFontForWidth('3', 12, 168)).toBe('2');
    expect(sanitizeLogoFilename('..\\..\\BAGUS LABEL.bmp')).toBe('BAGUS_LABEL.bmp');
  });
});
