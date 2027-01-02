import {
  evaluateCondition,
  interpolate,
  validateConditionSyntax,
  type ReceiptDataContext,
  type ReceiptDataScope,
} from './evaluator';
import {
  MAX_TEMPLATE_JSON_BYTES,
  getTemplateByteSize,
  sanitizeDividerChar,
  sanitizeToAscii,
  type ReceiptElement,
  type ReceiptTemplateDoc,
  type ReceiptTextAlign,
  type ReceiptTextSize,
} from './schema';

export type PaperWidthMm = 58 | 80;
export type PreviewRenderMode = 'values' | 'tokens';

export interface SimulationOptions {
  paperWidthMm: PaperWidthMm;
  renderMode?: PreviewRenderMode;
  showHidden?: boolean;
  selectedBandIndex?: number | null;
  selectedElementIndex?: number | null;
  simulateReprint?: boolean;
  simulateLogoFailure?: boolean;
  availableLogoNames?: ReadonlySet<string>;
}

export interface SimulationWarning {
  severity: 'info' | 'warning' | 'error';
  message: string;
  bandIndex?: number;
  elementIndex?: number;
}

export type SimulatedLineKind =
  | 'text'
  | 'lr'
  | 'divider'
  | 'spacer'
  | 'image'
  | 'qrcode'
  | 'qr_footer'
  | 'cut'
  | 'open_drawer';

export interface SimulatedLine {
  key: string;
  kind: SimulatedLineKind;
  bandIndex: number;
  bandName: string;
  bandKind: 'static' | 'repeat';
  bandWhen?: string;
  elementIndex: number;
  text: string;
  align: ReceiptTextAlign;
  bold: boolean;
  font: 'A' | 'B';
  size: ReceiptTextSize;
  isGhost: boolean;
  hiddenReason?: string;
  drawerBlocked?: boolean;
  logoName?: string;
  logoMaxWidthPx?: number;
  logoThreshold?: number;
  logoFallback?: 'store_logo' | 'none';
  qrData?: string;
  qrModuleSize?: number;
  footerLines?: string[];
  cutMode?: 'full' | 'partial';
  autoCutFallback?: boolean;
}

export interface SimulationResult {
  paperWidthMm: PaperWidthMm;
  maxChars: number;
  paperDots: number;
  byteSize: number;
  lines: SimulatedLine[];
  warnings: SimulationWarning[];
  bandSummaries: Array<{
    bandIndex: number;
    name: string;
    kind: 'static' | 'repeat';
    when?: string;
    hidden: boolean;
    hiddenReason?: string;
  }>;
}

/**
 * Exact parity with EscPosReceiptBuilder.PrintLRStatic (C#) and EscPosTemplateRenderer.printLR (Dart).
 */
export function printLR(left: string, right: string, maxWidth: number): string {
  if (maxWidth <= 0) return '';
  let l = left ?? '';
  const r = right ?? '';
  if (r.length >= maxWidth) {
    return r.length === maxWidth ? r : r.slice(0, maxWidth);
  }
  if (l.length + r.length > maxWidth) {
    const availableLeft = Math.max(0, maxWidth - r.length - 1);
    l = availableLeft > 0 ? l.slice(0, availableLeft) : '';
  }
  const spaces = Math.max(0, maxWidth - l.length - r.length);
  return `${l}${' '.repeat(spaces)}${r}`;
}

/**
 * Exact parity with EscPosReceiptBuilder.WordWrapStatic (C#) and EscPosTemplateRenderer.wordWrap (Dart).
 */
export function wordWrap(text: string, maxChars: number): string[] {
  const lines: string[] = [];
  if (!text || maxChars <= 0) return lines;

  const words = text.split(' ');
  let current = '';

  for (const word of words) {
    if (current.length === 0) {
      if (word.length <= maxChars) {
        current = word;
      } else {
        let rem = word;
        while (rem.length > maxChars) {
          lines.push(rem.slice(0, maxChars));
          rem = rem.slice(maxChars);
        }
        current = rem;
      }
    } else if (current.length + word.length + 1 <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      if (word.length > maxChars) {
        let rem = word;
        while (rem.length > maxChars) {
          lines.push(rem.slice(0, maxChars));
          rem = rem.slice(maxChars);
        }
        current = rem;
      } else {
        current = word;
      }
    }
  }

  if (current.length > 0) lines.push(current);
  return lines;
}

function parseWidthScale(size?: ReceiptTextSize): number {
  return size === '2x1' || size === '2x2' ? 2 : 1;
}

function cloneContext(raw: ReceiptDataContext, simulateReprint: boolean): ReceiptDataContext {
  const flags: Record<string, boolean> = {
    ...raw.flags,
    logo_printed: false,
  };
  if (simulateReprint) {
    flags.open_drawer = false;
  }
  return {
    store: { ...raw.store },
    tx: raw.tx ? { ...raw.tx } : undefined,
    return: raw.return ? { ...raw.return } : undefined,
    shift: raw.shift ? { ...raw.shift } : undefined,
    member: raw.member ? { ...raw.member } : undefined,
    items: raw.items ? raw.items.map((item) => ({ ...item })) : undefined,
    flags,
  };
}

function resolveDisplayText(
  raw: string | undefined,
  ctx: ReceiptDataContext,
  scope: ReceiptDataScope | null,
  renderMode: PreviewRenderMode,
): string {
  if (!raw) return '';
  if (renderMode === 'tokens') return raw;
  return interpolate(raw, ctx, scope);
}

export function simulateReceiptTemplate(
  doc: ReceiptTemplateDoc,
  rawCtx: ReceiptDataContext,
  options: SimulationOptions,
): SimulationResult {
  const paperWidthMm: PaperWidthMm = options.paperWidthMm === 80 ? 80 : 58;
  const maxChars = paperWidthMm === 58 ? 32 : 48;
  const paperDots = paperWidthMm === 58 ? 384 : 576;
  const renderMode: PreviewRenderMode = options.renderMode ?? 'values';
  const showHidden = Boolean(options.showHidden);
  const simulateReprint = Boolean(options.simulateReprint);
  const simulateLogoFailure = Boolean(options.simulateLogoFailure);

  const byteSize = getTemplateByteSize(doc);
  const warnings: SimulationWarning[] = [];
  const lines: SimulatedLine[] = [];
  const bandSummaries: SimulationResult['bandSummaries'] = [];

  if (byteSize > MAX_TEMPLATE_JSON_BYTES) {
    warnings.push({
      severity: 'error',
      message: `Ukuran template ${(byteSize / 1024).toFixed(1)} KB melebihi batas 64 KB.`,
    });
  }

  const ctx = cloneContext(rawCtx, simulateReprint);
  let cutEmitted = false;
  let lineSeq = 0;
  let fontBInfoShown = false;
  let qrAndroidInfoShown = false;

  const pushLine = (entry: Omit<SimulatedLine, 'key'>) => {
    lines.push({ ...entry, key: `sim-${lineSeq++}` });
  };

  const renderElement = (
    el: ReceiptElement,
    bandIndex: number,
    bandName: string,
    bandKind: 'static' | 'repeat',
    bandWhen: string | undefined,
    elementIndex: number,
    scope: ReceiptDataScope | null,
    parentHiddenReason: string | undefined,
    iterationSuffix: string,
  ) => {
    const isBandSelected = options.selectedBandIndex === bandIndex;
    const isElSelected = isBandSelected && options.selectedElementIndex === elementIndex;
    const shouldRevealGhost = showHidden || isBandSelected || isElSelected;

    // Validate condition syntax on first iteration only to prevent duplicate warnings.
    if (iterationSuffix === '' || iterationSuffix === '0') {
      const check = validateConditionSyntax(el.when);
      if (!check.valid && check.error) {
        warnings.push({
          severity: 'warning',
          message: `Band '${bandName}' elemen #${elementIndex + 1} (${el.type}): kondisi when tidak valid — ${check.error}`,
          bandIndex,
          elementIndex,
        });
      }
    }

    const condEval = evaluateCondition(el.when, ctx, scope);
    let hiddenReason = parentHiddenReason;
    if (!hiddenReason && el.when?.trim() && !condEval.result) {
      hiddenReason = condEval.error
        ? `Kondisi invalid: ${el.when}`
        : `Tersembunyi: ${el.when} = false`;
    }

    // Hard runtime guard: open_drawer cannot override reprint/AutoOpenDrawer.
    const isDrawerBlocked = el.type === 'open_drawer' && !ctx.flags.open_drawer;
    if (isDrawerBlocked && !hiddenReason) {
      hiddenReason = simulateReprint
        ? 'Diblokir otomatis saat mode reprint'
        : 'Diblokir runtime flags.open_drawer = false';
    }

    const isGhost = Boolean(hiddenReason);
    if (isGhost && !shouldRevealGhost) {
      return;
    }

    const size: ReceiptTextSize = el.size ?? '1x1';
    const font: 'A' | 'B' = el.font ?? 'A';
    const wScale = parseWidthScale(size);
    // Parity: C# & Dart do NOT expand maxChars when font === 'B'.
    const effectiveMaxChars = wScale >= 2 ? Math.max(1, Math.floor(maxChars / 2)) : maxChars;

    if (font === 'B' && !fontBInfoShown && (el.type === 'text' || el.type === 'lr')) {
      fontBInfoShown = true;
      warnings.push({
        severity: 'info',
        message: 'Font B mengecilkan glyph fisik printer, namun POS tetap membatasi wrap di 32/48 karakter.',
        bandIndex,
        elementIndex,
      });
    }

    switch (el.type) {
      case 'text': {
        const align: ReceiptTextAlign = el.align ?? 'left';
        const display = resolveDisplayText(el.value, ctx, scope, renderMode);
        const normalized = display.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
        const segments = normalized.split('\n');
        const shouldWrap = el.wrap ?? true;

        for (const seg of segments) {
          if (seg === '') {
            pushLine({
              kind: 'text',
              bandIndex,
              bandName,
              bandKind,
              bandWhen,
              elementIndex,
              text: '',
              align,
              bold: Boolean(el.bold),
              font,
              size,
              isGhost,
              hiddenReason,
            });
            continue;
          }
          const rows =
            renderMode === 'tokens'
              ? [seg]
              : shouldWrap
                ? wordWrap(sanitizeToAscii(seg), effectiveMaxChars)
                : [sanitizeToAscii(seg).slice(0, effectiveMaxChars)];
          for (const rowText of rows) {
            pushLine({
              kind: 'text',
              bandIndex,
              bandName,
              bandKind,
              bandWhen,
              elementIndex,
              text: rowText,
              align,
              bold: Boolean(el.bold),
              font,
              size,
              isGhost,
              hiddenReason,
            });
          }
        }
        break;
      }

      case 'lr': {
        const rawLeft = el.left ?? '';
        const rawRight = el.right ?? '';
        if (
          (iterationSuffix === '' || iterationSuffix === '0') &&
          (/[\r\n]/.test(rawLeft) || /[\r\n]/.test(rawRight))
        ) {
          warnings.push({
            severity: 'warning',
            message: `Band '${bandName}' elemen #${elementIndex + 1} (lr): karakter newline dibuang tanpa memecah baris di POS.`,
            bandIndex,
            elementIndex,
          });
        }
        const left = resolveDisplayText(rawLeft, ctx, scope, renderMode);
        const right = resolveDisplayText(rawRight, ctx, scope, renderMode);
        const rendered =
          renderMode === 'tokens'
            ? `${left}  ···  ${right}`
            : printLR(
                sanitizeToAscii(left.replace(/[\r\n]/g, '')),
                sanitizeToAscii(right.replace(/[\r\n]/g, '')),
                effectiveMaxChars,
              );
        pushLine({
          kind: 'lr',
          bandIndex,
          bandName,
          bandKind,
          bandWhen,
          elementIndex,
          text: rendered,
          align: 'left', // C# & Dart always force LeftAlign on lr
          bold: Boolean(el.bold),
          font,
          size,
          isGhost,
          hiddenReason,
        });
        break;
      }

      case 'divider': {
        const ch = sanitizeDividerChar(el.char);
        pushLine({
          kind: 'divider',
          bandIndex,
          bandName,
          bandKind,
          bandWhen,
          elementIndex,
          text: ch.repeat(maxChars),
          align: 'left',
          bold: false,
          font: 'A',
          size: '1x1',
          isGhost,
          hiddenReason,
        });
        break;
      }

      case 'spacer': {
        const count =
          typeof el.lines === 'number' ? Math.max(1, Math.min(5, Math.round(el.lines))) : 1;
        for (let s = 0; s < count; s++) {
          pushLine({
            kind: 'spacer',
            bandIndex,
            bandName,
            bandKind,
            bandWhen,
            elementIndex,
            text: '',
            align: 'left',
            bold: false,
            font: 'A',
            size: '1x1',
            isGhost,
            hiddenReason,
          });
        }
        break;
      }

      case 'image': {
        const rawLogoName = el.logo_name?.trim() ?? '';
        const fallback = el.fallback ?? 'store_logo';
        const hasBucketLogo =
          rawLogoName !== '' &&
          !simulateLogoFailure &&
          (!options.availableLogoNames || options.availableLogoNames.has(rawLogoName));
        const hasFallbackLogo = !simulateLogoFailure && fallback !== 'none';

        if (!isGhost && rawLogoName && options.availableLogoNames && !options.availableLogoNames.has(rawLogoName)) {
          warnings.push({
            severity: 'warning',
            message: `Logo '${rawLogoName}' belum ditemukan di bucket logo/receipt-logos/.`,
            bandIndex,
            elementIndex,
          });
        }

        const willPrint = hasBucketLogo || hasFallbackLogo;
        if (!isGhost && willPrint) {
          ctx.flags.logo_printed = true;
        }

        const requestedWidth = el.max_width_px ?? 90;
        const clampedWidth = Math.max(8, Math.min(paperDots, requestedWidth));
        const alignedWidth = Math.max(8, clampedWidth - (clampedWidth % 8));

        if (!isGhost && !willPrint && !shouldRevealGhost) {
          break;
        }

        pushLine({
          kind: 'image',
          bandIndex,
          bandName,
          bandKind,
          bandWhen,
          elementIndex,
          text: rawLogoName || 'Logo Toko (Fallback)',
          align: el.align ?? 'center',
          bold: false,
          font: 'A',
          size: '1x1',
          isGhost: isGhost || !willPrint,
          hiddenReason: hiddenReason ?? (!willPrint ? 'Logo gagal dimuat / tidak tersedia' : undefined),
          logoName: rawLogoName || undefined,
          logoMaxWidthPx: alignedWidth,
          logoThreshold: el.threshold ?? 128,
          logoFallback: fallback,
        });
        break;
      }

      case 'qrcode': {
        const qrRaw = el.value ?? el.qr ?? '';
        const qrVal = resolveDisplayText(qrRaw, ctx, scope, renderMode) || '-';
        const modSize = Math.max(1, Math.min(8, el.max_width_px ?? 2));
        if (!qrAndroidInfoShown && el.max_width_px !== undefined && el.max_width_px !== 2) {
          qrAndroidInfoShown = true;
          warnings.push({
            severity: 'info',
            message: `Ukuran modul QR (${modSize}) berlaku di Desktop; Android saat ini selalu memakai size 2.`,
            bandIndex,
            elementIndex,
          });
        }
        pushLine({
          kind: 'qrcode',
          bandIndex,
          bandName,
          bandKind,
          bandWhen,
          elementIndex,
          text: qrVal,
          align: el.align ?? 'center',
          bold: false,
          font: 'A',
          size: '1x1',
          isGhost,
          hiddenReason,
          qrData: qrVal,
          qrModuleSize: modSize,
        });
        break;
      }

      case 'qr_footer': {
        const qrRaw = el.qr ?? el.value ?? '';
        const qrVal = resolveDisplayText(qrRaw, ctx, scope, renderMode) || '-';
        const rawLines = Array.isArray(el.lines) ? el.lines.slice(0, 3) : [];
        const resolvedLines = rawLines.map((ln) =>
          resolveDisplayText(ln, ctx, scope, renderMode),
        );
        if (paperWidthMm === 58 && (iterationSuffix === '' || iterationSuffix === '0')) {
          resolvedLines.forEach((ln, idx) => {
            if (ln.length > 28) {
              warnings.push({
                severity: 'warning',
                message: `qr_footer baris ${idx + 1} (${ln.length} char) melebihi ~28 char di 58mm; dapat terpotong di Android.`,
                bandIndex,
                elementIndex,
              });
            }
          });
        }
        pushLine({
          kind: 'qr_footer',
          bandIndex,
          bandName,
          bandKind,
          bandWhen,
          elementIndex,
          text: qrVal,
          align: 'center',
          bold: true,
          font: 'A',
          size: '1x1',
          isGhost,
          hiddenReason,
          qrData: qrVal,
          footerLines: resolvedLines,
        });
        break;
      }

      case 'cut': {
        if (!isGhost) cutEmitted = true;
        pushLine({
          kind: 'cut',
          bandIndex,
          bandName,
          bandKind,
          bandWhen,
          elementIndex,
          text: el.mode === 'partial' ? 'POTONG KERTAS (PARTIAL)' : 'POTONG KERTAS (FULL)',
          align: 'center',
          bold: false,
          font: 'A',
          size: '1x1',
          isGhost,
          hiddenReason,
          cutMode: el.mode ?? 'full',
        });
        break;
      }

      case 'open_drawer': {
        pushLine({
          kind: 'open_drawer',
          bandIndex,
          bandName,
          bandKind,
          bandWhen,
          elementIndex,
          text: 'BUKA LACI KAS (Pin 2 & 5)',
          align: 'center',
          bold: false,
          font: 'A',
          size: '1x1',
          isGhost: isGhost || isDrawerBlocked,
          hiddenReason,
          drawerBlocked: isDrawerBlocked,
        });
        break;
      }
    }
  };

  doc.bands.forEach((band, bandIndex) => {
    const alias = band.as?.trim() || 'item';
    const bandWhenCheck = validateConditionSyntax(band.when, {
      disallowPrefixes: band.kind === 'repeat' ? ['item', alias] : undefined,
    });
    if (!bandWhenCheck.valid && bandWhenCheck.error) {
      warnings.push({
        severity: 'warning',
        message: `Band '${band.name}': kondisi when tidak valid — ${bandWhenCheck.error}`,
        bandIndex,
      });
    } else if (bandWhenCheck.warning) {
      warnings.push({
        severity: 'warning',
        message: `Band '${band.name}': ${bandWhenCheck.warning}`,
        bandIndex,
      });
    }

    // Parity: C# & Dart evaluate band.when BEFORE iterating items (no item scope).
    const bandEval = evaluateCondition(band.when, ctx, null);
    const bandHiddenReason =
      band.when?.trim() && !bandEval.result
        ? bandEval.error
          ? `Kondisi band invalid: ${band.when}`
          : `Tersembunyi: ${band.when} = false`
        : undefined;

    bandSummaries.push({
      bandIndex,
      name: band.name,
      kind: band.kind,
      when: band.when,
      hidden: Boolean(bandHiddenReason),
      hiddenReason: bandHiddenReason,
    });

    if (band.kind === 'repeat') {
      const collectionKey = band.source?.trim() ?? '';
      const rawRows =
        collectionKey.toLowerCase() === 'items' && Array.isArray(ctx.items) ? ctx.items : [];
      if (rawRows.length === 0) {
        if (showHidden || options.selectedBandIndex === bandIndex) {
          band.elements.forEach((el, elementIndex) => {
            renderElement(
              el,
              bandIndex,
              band.name,
              band.kind,
              band.when,
              elementIndex,
              null,
              bandHiddenReason ?? `Data '${collectionKey}' kosong`,
              '',
            );
          });
        }
        return;
      }

      rawRows.forEach((row, rowIdx) => {
        const scope: ReceiptDataScope = { [alias]: row };
        band.elements.forEach((el, elementIndex) => {
          renderElement(
            el,
            bandIndex,
            band.name,
            band.kind,
            band.when,
            elementIndex,
            scope,
            bandHiddenReason,
            String(rowIdx),
          );
        });
      });
    } else {
      band.elements.forEach((el, elementIndex) => {
        renderElement(
          el,
          bandIndex,
          band.name,
          band.kind,
          band.when,
          elementIndex,
          null,
          bandHiddenReason,
          '',
        );
      });
    }
  });

  if (doc.auto_cut && !cutEmitted) {
    warnings.push({
      severity: 'info',
      message: 'Template tidak memuat elemen cut; POS akan menambahkan feed + potong kertas otomatis (auto_cut).',
    });
    pushLine({
      kind: 'cut',
      bandIndex: -1,
      bandName: 'auto_cut',
      bandKind: 'static',
      elementIndex: -1,
      text: 'POTONG KERTAS OTOMATIS (auto_cut)',
      align: 'center',
      bold: false,
      font: 'A',
      size: '1x1',
      isGhost: false,
      cutMode: 'full',
      autoCutFallback: true,
    });
  }

  return {
    paperWidthMm,
    maxChars,
    paperDots,
    byteSize,
    lines,
    warnings,
    bandSummaries,
  };
}
