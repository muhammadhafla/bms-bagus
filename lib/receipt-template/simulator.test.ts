import { describe, it, expect } from 'vitest';
import {
  createStarterTemplate,
  parseReceiptTemplateDoc,
  receiptTemplateBodySchema,
  sanitizeDividerChar,
} from './schema';
import { RECEIPT_SAMPLE_PRESETS, getDefaultPreset } from './presets';
import { printLR, simulateReceiptTemplate, wordWrap } from './simulator';

describe('Receipt Template Schema & Simulator (POS renderer parity)', () => {
  it('validates all 3 canonical starter templates (SALE, RETURN, SHIFT_REPORT)', () => {
    for (const type of ['SALE', 'RETURN', 'SHIFT_REPORT'] as const) {
      const starter = createStarterTemplate(type);
      const parsed = parseReceiptTemplateDoc(starter);
      expect(parsed.error).toBeNull();
      expect(parsed.data).not.toBeNull();

      const preset = getDefaultPreset(type);
      const sim = simulateReceiptTemplate(starter, preset.context, { paperWidthMm: 58 });
      expect(sim.lines.length).toBeGreaterThan(0);
    }
  });

  it('rejects numeric size on qrcode (protects C# ReceiptElement deserialization)', () => {
    const broken = {
      schema_version: 2,
      type: 'SALE',
      auto_cut: true,
      bands: [
        {
          name: 'footer',
          kind: 'static',
          elements: [{ type: 'qrcode', value: '123', size: 4 }],
        },
      ],
    };
    const parsed = parseReceiptTemplateDoc(broken);
    expect(parsed.data).toBeNull();
    expect(parsed.error).not.toBeNull();
  });

  it('rejects path traversal logo_name and body/template type mismatch', () => {
    const badLogo = {
      schema_version: 2,
      type: 'SALE',
      auto_cut: true,
      bands: [
        {
          name: 'header',
          kind: 'static',
          elements: [{ type: 'image', logo_name: '../secret.png' }],
        },
      ],
    };
    expect(parseReceiptTemplateDoc(badLogo).data).toBeNull();

    const mismatch = receiptTemplateBodySchema.safeParse({
      name: 'Test',
      type: 'RETURN',
      gudang_id: null,
      is_active: false,
      template: createStarterTemplate('SALE'),
    });
    expect(mismatch.success).toBe(false);
  });

  it('matches C# and Dart PrintLR & WordWrap exact character math', () => {
    expect(printLR('TOTAL', '45.000', 32)).toHaveLength(32);
    expect(printLR('TOTAL', '45.000', 32).startsWith('TOTAL')).toBe(true);
    expect(printLR('TOTAL', '45.000', 32).endsWith('45.000')).toBe(true);
    expect(printLR('Very long label here', '123456', 12)).toBe('Very  123456');

    expect(wordWrap('Minyak Goreng Kemasan Pouch 1L', 16)).toEqual([
      'Minyak Goreng',
      'Kemasan Pouch 1L',
    ]);
  });

  it('keeps font B at 32/48 chars, forces LeftAlign on lr, and warns on lr newline', () => {
    const doc = {
      schema_version: 2 as const,
      type: 'SALE' as const,
      auto_cut: false,
      bands: [
        {
          name: 'body',
          kind: 'static' as const,
          elements: [
            {
              type: 'text' as const,
              font: 'B' as const,
              value: '123456789012345678901234567890123456',
            },
            {
              type: 'lr' as const,
              left: 'A\nB',
              right: '10',
              align: 'right' as const,
              size: '2x1' as const,
            },
          ],
        },
      ],
    };

    const sim = simulateReceiptTemplate(doc, getDefaultPreset('SALE').context, {
      paperWidthMm: 58,
    });
    // Font B wraps at 32 chars, not 42
    expect(sim.lines[0].text).toHaveLength(32);
    expect(sim.lines[1].text).toBe('3456');
    // LR always LeftAlign and 2x1 halves maxChars to 16
    expect(sim.lines[2].align).toBe('left');
    expect(sim.lines[2].text).toHaveLength(16);
    expect(sim.warnings.some((w) => w.message.includes('newline'))).toBe(true);
    expect(sim.warnings.some((w) => w.message.includes('Font B'))).toBe(true);
  });

  it('sanitizes divider char and warns on qr_footer > 28 chars in 58mm', () => {
    expect(sanitizeDividerChar('—')).toBe('-');
    expect(sanitizeDividerChar('•')).toBe('*');
    expect(sanitizeDividerChar('×')).toBe('x');
    expect(sanitizeDividerChar('🔥')).toBe('?');

    const doc = {
      schema_version: 2 as const,
      type: 'SALE' as const,
      auto_cut: true,
      bands: [
        {
          name: 'footer',
          kind: 'static' as const,
          elements: [
            {
              type: 'qr_footer' as const,
              qr: 'STRUK-001',
              lines: ['Teks ini sangat panjang sekali melebihi dua puluh delapan karakter'],
            },
            { type: 'open_drawer' as const, when: 'flags.open_drawer' },
          ],
        },
      ],
    };

    const sim = simulateReceiptTemplate(doc, getDefaultPreset('SALE').context, {
      paperWidthMm: 58,
      simulateReprint: true,
      showHidden: true,
    });
    expect(sim.warnings.some((w) => w.message.includes('qr_footer baris 1'))).toBe(true);
    expect(sim.warnings.some((w) => w.message.includes('auto_cut'))).toBe(true);

    const drawerLine = sim.lines.find((l) => l.kind === 'open_drawer');
    expect(drawerLine?.drawerBlocked).toBe(true);
    expect(drawerLine?.isGhost).toBe(true);
  });

  it('renders Android member points safely without showing total points 0', () => {
    const androidPreset = RECEIPT_SAMPLE_PRESETS.find((p) => p.id === 'sale-android-member')!;
    const sim = simulateReceiptTemplate(createStarterTemplate('SALE'), androidPreset.context, {
      paperWidthMm: 58,
    });
    const textDump = sim.lines.map((l) => l.text).join('\n');
    expect(textDump).toContain('Poin Didapat: +38 Poin');
    expect(textDump).not.toContain('Total Poin Anda: 0');
  });

  it('reveals hidden member band as ghost when showHidden is enabled on non-member preset', () => {
    const guestPreset = RECEIPT_SAMPLE_PRESETS.find((p) => p.id === 'sale-cash-guest')!;
    const normal = simulateReceiptTemplate(createStarterTemplate('SALE'), guestPreset.context, {
      paperWidthMm: 58,
      showHidden: false,
    });
    expect(normal.lines.some((l) => l.bandName === 'member')).toBe(false);

    const ghost = simulateReceiptTemplate(createStarterTemplate('SALE'), guestPreset.context, {
      paperWidthMm: 58,
      showHidden: true,
    });
    const memberLines = ghost.lines.filter((l) => l.bandName === 'member');
    expect(memberLines.length).toBeGreaterThan(0);
    expect(memberLines.every((l) => l.isGhost)).toBe(true);
  });
});
