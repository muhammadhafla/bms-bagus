/**
 * Safe whitelist-only expression evaluator & template interpolator.
 * 1:1 TypeScript port of BMSPOS.Core/Printing/ReceiptExpressionEvaluator.cs.
 */

export type ReceiptDataScope = Record<string, unknown>;

export interface ReceiptDataContext {
  store: Record<string, unknown>;
  tx?: Record<string, unknown>;
  return?: Record<string, unknown>;
  shift?: Record<string, unknown>;
  member?: Record<string, unknown>;
  flags: Record<string, boolean>;
  items?: Array<Record<string, unknown>>;
}

const PLACEHOLDER_RE = /\{\{([^{}]+)\}\}/g;
const ID_NUMBER_FORMAT = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
const ID_MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const ID_MONTHS_LONG = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export interface PlaceholderToken {
  raw: string;
  path: string;
  filter: string | null;
  start: number;
  end: number;
}

export function extractPlaceholders(template: string | undefined | null): PlaceholderToken[] {
  if (!template) return [];
  const tokens: PlaceholderToken[] = [];
  PLACEHOLDER_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = PLACEHOLDER_RE.exec(template)) !== null) {
    const inner = (match[1] ?? '').trim();
    if (!inner) continue;
    const pipeIdx = inner.indexOf('|');
    const path = pipeIdx >= 0 ? inner.slice(0, pipeIdx).trim() : inner;
    const filter = pipeIdx >= 0 ? inner.slice(pipeIdx + 1).trim() : null;
    tokens.push({
      raw: match[0],
      path,
      filter: filter || null,
      start: match.index,
      end: match.index + match[0].length,
    });
  }
  return tokens;
}

export function resolveContextPath(
  path: string,
  ctx: ReceiptDataContext,
  scope?: ReceiptDataScope | null,
): unknown {
  const trimmed = path.trim();
  if (!trimmed) return null;
  const parts = trimmed.split('.');
  if (parts.length === 0) return null;

  const rootKey = parts[0];
  let current: unknown;

  if (scope && Object.prototype.hasOwnProperty.call(scope, rootKey)) {
    current = scope[rootKey];
  } else {
    const ctxRecord = ctx as unknown as Record<string, unknown>;
    const matchedKey = Object.keys(ctxRecord).find(
      (k) => k.toLowerCase() === rootKey.toLowerCase(),
    );
    if (!matchedKey) return null;
    current = ctxRecord[matchedKey];
  }

  for (let i = 1; i < parts.length; i++) {
    if (current === null || current === undefined || typeof current !== 'object') return null;
    const rec = current as Record<string, unknown>;
    const targetKey = Object.keys(rec).find((k) => k.toLowerCase() === parts[i].toLowerCase());
    if (!targetKey) return null;
    current = rec[targetKey];
  }

  return current;
}

function tryToNumber(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim() !== '') {
    const parsed = Number(raw.trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function formatNumberId(value: number): string {
  if (Number.isInteger(value)) {
    return ID_NUMBER_FORMAT.format(value);
  }
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 4 }).format(value);
}

function getWibParts(date: Date): {
  yyyy: string;
  MM: string;
  MMM: string;
  MMMM: string;
  dd: string;
  HH: string;
  mm: string;
  ss: string;
} {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(date);
  const get = (t: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === t)?.value ?? '00';
  const monthIdx = Math.max(0, Math.min(11, Number(get('month')) - 1));
  const rawHour = get('hour');
  return {
    yyyy: get('year'),
    MM: get('month'),
    MMM: ID_MONTHS_SHORT[monthIdx] ?? '',
    MMMM: ID_MONTHS_LONG[monthIdx] ?? '',
    dd: get('day'),
    HH: rawHour === '24' ? '00' : rawHour,
    mm: get('minute'),
    ss: get('second'),
  };
}

function formatDatePattern(raw: unknown, pattern: string): string {
  if (raw === null || raw === undefined) return '';
  let date: Date | null = null;
  if (raw instanceof Date) {
    date = Number.isNaN(raw.getTime()) ? null : raw;
  } else if (typeof raw === 'string') {
    const parsed = new Date(raw);
    date = Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  if (!date) return String(raw);

  const p = getWibParts(date);
  const effective = pattern.trim() || 'dd-MM-yyyy HH.mm';
  return effective
    .replace(/MMMM/g, p.MMMM)
    .replace(/MMM/g, p.MMM)
    .replace(/yyyy/g, p.yyyy)
    .replace(/MM/g, p.MM)
    .replace(/dd/g, p.dd)
    .replace(/HH/g, p.HH)
    .replace(/mm/g, p.mm)
    .replace(/ss/g, p.ss);
}

export function applyFilter(raw: unknown, filter: string | null | undefined): string {
  if (!filter || filter.trim() === '') {
    if (raw === null || raw === undefined) return '';
    if (typeof raw === 'boolean') return raw ? 'true' : 'false';
    if (raw instanceof Date) return formatDatePattern(raw, 'dd-MM-yyyy HH.mm');
    if (typeof raw === 'number') return formatNumberId(raw);
    return String(raw);
  }

  const trimmed = filter.trim();
  const lower = trimmed.toLowerCase();

  if (lower === 'num') {
    const n = tryToNumber(raw);
    return n !== null ? formatNumberId(n) : raw === null || raw === undefined ? '' : String(raw);
  }
  if (lower === 'currency') {
    const n = tryToNumber(raw);
    return n !== null ? `Rp ${formatNumberId(n)}` : raw === null || raw === undefined ? '' : String(raw);
  }
  if (lower === 'signed') {
    const n = tryToNumber(raw);
    if (n === null) return raw === null || raw === undefined ? '' : String(raw);
    if (n > 0) return `+${formatNumberId(n)}`;
    if (n < 0) return `-${formatNumberId(Math.abs(n))}`;
    return '0';
  }
  if (lower === 'upper') {
    return (raw === null || raw === undefined ? '' : String(raw)).toUpperCase();
  }
  if (lower === 'lower') {
    return (raw === null || raw === undefined ? '' : String(raw)).toLowerCase();
  }
  if (lower.startsWith('date:')) {
    return formatDatePattern(raw, trimmed.slice(5));
  }

  return raw === null || raw === undefined ? '' : String(raw);
}

export function interpolate(
  template: string | undefined | null,
  ctx: ReceiptDataContext,
  scope?: ReceiptDataScope | null,
): string {
  if (!template) return '';
  return template.replace(PLACEHOLDER_RE, (_, innerRaw: string) => {
    const inner = innerRaw.trim();
    if (!inner) return '';
    const pipeIdx = inner.indexOf('|');
    const path = pipeIdx >= 0 ? inner.slice(0, pipeIdx).trim() : inner;
    const filter = pipeIdx >= 0 ? inner.slice(pipeIdx + 1).trim() : null;
    const val = resolveContextPath(path, ctx, scope);
    return applyFilter(val, filter);
  });
}

type TokenKind =
  | 'LParen'
  | 'RParen'
  | 'Not'
  | 'And'
  | 'Or'
  | 'Eq'
  | 'Neq'
  | 'Lt'
  | 'Lte'
  | 'Gt'
  | 'Gte'
  | 'String'
  | 'Number'
  | 'Bool'
  | 'Null'
  | 'Ident';

interface Token {
  kind: TokenKind;
  text: string;
}

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ kind: 'LParen', text: '(' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ kind: 'RParen', text: ')' });
      i++;
      continue;
    }
    const two = input.slice(i, i + 2);
    if (two === '&&') {
      tokens.push({ kind: 'And', text: '&&' });
      i += 2;
      continue;
    }
    if (two === '||') {
      tokens.push({ kind: 'Or', text: '||' });
      i += 2;
      continue;
    }
    if (two === '==') {
      tokens.push({ kind: 'Eq', text: '==' });
      i += 2;
      continue;
    }
    if (two === '!=') {
      tokens.push({ kind: 'Neq', text: '!=' });
      i += 2;
      continue;
    }
    if (two === '<=') {
      tokens.push({ kind: 'Lte', text: '<=' });
      i += 2;
      continue;
    }
    if (two === '>=') {
      tokens.push({ kind: 'Gte', text: '>=' });
      i += 2;
      continue;
    }
    if (ch === '!') {
      tokens.push({ kind: 'Not', text: '!' });
      i++;
      continue;
    }
    if (ch === '<') {
      tokens.push({ kind: 'Lt', text: '<' });
      i++;
      continue;
    }
    if (ch === '>') {
      tokens.push({ kind: 'Gt', text: '>' });
      i++;
      continue;
    }
    if (ch === "'" || ch === '"') {
      const quote = ch;
      i++;
      let raw = '';
      while (i < input.length && input[i] !== quote) {
        if (input[i] === '\\' && i + 1 < input.length) {
          raw += input[i + 1];
          i += 2;
        } else {
          raw += input[i];
          i++;
        }
      }
      if (i >= input.length) throw new Error('String literal tidak ditutup.');
      tokens.push({ kind: 'String', text: raw });
      i++;
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === '-' && i + 1 < input.length && /[0-9]/.test(input[i + 1]))) {
      const start = i;
      i++;
      while (i < input.length && /[0-9.]/.test(input[i])) i++;
      tokens.push({ kind: 'Number', text: input.slice(start, i) });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      const start = i;
      i++;
      while (i < input.length && /[a-zA-Z0-9_.]/.test(input[i])) i++;
      const ident = input.slice(start, i);
      const lower = ident.toLowerCase();
      if (lower === 'true' || lower === 'false') {
        tokens.push({ kind: 'Bool', text: ident });
      } else if (lower === 'null') {
        tokens.push({ kind: 'Null', text: ident });
      } else {
        tokens.push({ kind: 'Ident', text: ident });
      }
      continue;
    }

    throw new Error(`Karakter tidak valid '${ch}' di posisi ${i}.`);
  }

  return tokens;
}

function toBool(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    return value.length > 0 && value.toLowerCase() !== 'false' && value !== '0';
  }
  return true;
}

function areEqual(left: unknown, right: unknown): boolean {
  if ((left === null || left === undefined) && typeof right === 'string') return right.length === 0;
  if ((right === null || right === undefined) && typeof left === 'string') return left.length === 0;
  if ((left === null || left === undefined) && (right === null || right === undefined)) return true;
  if (left === null || left === undefined || right === null || right === undefined) return false;

  const ln = tryToNumber(left);
  const rn = tryToNumber(right);
  if (ln !== null && rn !== null) return ln === rn;

  if (typeof left === 'boolean' && typeof right === 'boolean') return left === right;
  return String(left) === String(right);
}

function compareValues(left: unknown, right: unknown): number {
  const ln = tryToNumber(left);
  const rn = tryToNumber(right);
  if (ln !== null && rn !== null) return ln < rn ? -1 : ln > rn ? 1 : 0;

  const ls = left === null || left === undefined ? '' : String(left);
  const rs = right === null || right === undefined ? '' : String(right);
  return ls < rs ? -1 : ls > rs ? 1 : 0;
}

class ConditionParser {
  private pos = 0;

  constructor(
    private readonly tokens: Token[],
    private readonly resolveIdent: (ident: string) => unknown,
  ) {}

  get isAtEnd(): boolean {
    return this.pos >= this.tokens.length;
  }

  private peek(): Token {
    return this.tokens[this.pos];
  }

  private consume(): Token {
    return this.tokens[this.pos++];
  }

  parseOr(): unknown {
    let left = this.parseAnd();
    while (!this.isAtEnd && this.peek().kind === 'Or') {
      this.consume();
      const right = this.parseAnd();
      left = toBool(left) || toBool(right);
    }
    return left;
  }

  private parseAnd(): unknown {
    let left = this.parseComparison();
    while (!this.isAtEnd && this.peek().kind === 'And') {
      this.consume();
      const right = this.parseComparison();
      left = toBool(left) && toBool(right);
    }
    return left;
  }

  private parseComparison(): unknown {
    const left = this.parseUnary();
    if (!this.isAtEnd) {
      const k = this.peek().kind;
      if (k === 'Eq' || k === 'Neq' || k === 'Lt' || k === 'Lte' || k === 'Gt' || k === 'Gte') {
        this.consume();
        const right = this.parseUnary();
        switch (k) {
          case 'Eq':
            return areEqual(left, right);
          case 'Neq':
            return !areEqual(left, right);
          case 'Lt':
            return compareValues(left, right) < 0;
          case 'Lte':
            return compareValues(left, right) <= 0;
          case 'Gt':
            return compareValues(left, right) > 0;
          case 'Gte':
            return compareValues(left, right) >= 0;
        }
      }
    }
    return left;
  }

  private parseUnary(): unknown {
    if (!this.isAtEnd && this.peek().kind === 'Not') {
      this.consume();
      return !toBool(this.parseUnary());
    }
    return this.parsePrimary();
  }

  private parsePrimary(): unknown {
    if (this.isAtEnd) throw new Error('Ekspresi tidak lengkap.');
    const token = this.consume();
    switch (token.kind) {
      case 'LParen': {
        const val = this.parseOr();
        if (this.isAtEnd || this.consume().kind !== 'RParen') {
          throw new Error('Kurung tutup ")" hilang.');
        }
        return val;
      }
      case 'String':
        return token.text;
      case 'Number': {
        const num = Number(token.text);
        if (!Number.isFinite(num)) throw new Error(`Angka tidak valid '${token.text}'.`);
        return num;
      }
      case 'Bool':
        return token.text.toLowerCase() === 'true';
      case 'Null':
        return null;
      case 'Ident':
        return this.resolveIdent(token.text);
      default:
        throw new Error(`Token tidak terduga '${token.text}'.`);
    }
  }
}

export function evaluateCondition(
  expression: string | undefined | null,
  ctx: ReceiptDataContext,
  scope?: ReceiptDataScope | null,
): { result: boolean; error: string | null } {
  if (!expression || expression.trim() === '') {
    return { result: true, error: null };
  }
  try {
    const tokens = tokenize(expression);
    if (tokens.length === 0) {
      return { result: false, error: 'Kondisi kosong.' };
    }
    const parser = new ConditionParser(tokens, (ident) => resolveContextPath(ident, ctx, scope));
    const value = parser.parseOr();
    if (!parser.isAtEnd) {
      return { result: false, error: `Token berlebih '${tokens[tokens.length - 1]?.text ?? ''}'.` };
    }
    return { result: toBool(value), error: null };
  } catch (err) {
    return { result: false, error: err instanceof Error ? err.message : 'Sintaks tidak valid.' };
  }
}

export function validateConditionSyntax(
  expression: string | undefined | null,
  opts?: { disallowPrefixes?: string[] },
): { valid: boolean; error: string | null; warning: string | null } {
  if (!expression || expression.trim() === '') {
    return { valid: true, error: null, warning: null };
  }
  try {
    const tokens = tokenize(expression);
    if (tokens.length === 0) {
      return { valid: false, error: 'Kondisi kosong.', warning: null };
    }
    const parser = new ConditionParser(tokens, () => null);
    parser.parseOr();
    if (!parser.isAtEnd) {
      return { valid: false, error: 'Terdapat token berlebih pada kondisi.', warning: null };
    }

    if (opts?.disallowPrefixes?.length) {
      for (const tok of tokens) {
        if (tok.kind !== 'Ident') continue;
        for (const prefix of opts.disallowPrefixes) {
          const clean = prefix.replace(/\.$/, '');
          if (tok.text === clean || tok.text.startsWith(`${clean}.`)) {
            return {
              valid: true,
              error: null,
              warning: `Variabel '${tok.text}' tidak tersedia pada kondisi band (dievaluasi sebelum loop item di POS).`,
            };
          }
        }
      }
    }

    return { valid: true, error: null, warning: null };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Sintaks kondisi tidak valid.',
      warning: null,
    };
  }
}

const KNOWN_CONDITION_LABELS: Record<string, string> = {
  'flags.has_member': 'Ada Member',
  'flags.has_member_points': 'Saldo Poin (Desktop)',
  '!flags.has_member_points && flags.has_points_earned': 'Poin Didapat (Android)',
  'flags.has_next_tier': 'Ada Tier Berikutnya',
  'flags.has_discount': 'Ada Diskon / Hemat',
  'flags.has_any_summary_discount': 'Ada Diskon Ringkasan',
  'flags.has_global_discount': 'Ada Diskon Nota',
  'flags.has_member_discount': 'Ada Diskon Tier',
  'flags.has_points_redeemed': 'Tukar Poin',
  'flags.has_cash': 'Bayar Tunai',
  'flags.has_qris': 'Bayar QRIS',
  'flags.open_drawer': 'Boleh Buka Laci',
  '!flags.logo_printed': 'Tanpa Logo',
  'flags.has_kas_masuk': 'Ada Kas Masuk',
  'flags.is_z_report': 'Hanya Z-Report',
  "store.outlet_name != ''": 'Cabang Diisi',
  "store.address != ''": 'Alamat Diisi',
  "store.phone != ''": 'Telepon Diisi',
  "shift.gudang_name != ''": 'Gudang Diisi',
  'item.is_free': 'Item Gratis',
  '!item.is_free': 'Item Berbayar',
  '!item.is_free && item.diskon > 0': 'Berbayar + Diskon',
  '!item.is_free && item.diskon == 0': 'Berbayar Normal',
};

export function describeCondition(expr: string | undefined | null): string {
  if (!expr || !expr.trim()) return '';
  const compact = expr.trim().replace(/\s+/g, ' ');
  return KNOWN_CONDITION_LABELS[compact] ?? (compact.length > 26 ? `${compact.slice(0, 25)}…` : compact);
}
