import { describe, it, expect } from 'vitest';
import {
  describeCondition,
  evaluateCondition,
  extractPlaceholders,
  interpolate,
  validateConditionSyntax,
} from './evaluator';
import { getDefaultPreset } from './presets';

describe('ReceiptExpressionEvaluator (1:1 C#/Dart parity)', () => {
  const saleCtx = getDefaultPreset('SALE').context;

  it('interpolates values with id-ID filters (num, currency, signed, upper, lower, date)', () => {
    expect(interpolate('{{tx.total | num}}', saleCtx)).toBe('45.000');
    expect(interpolate('{{tx.total | currency}}', saleCtx)).toBe('Rp 45.000');
    expect(interpolate('{{member.name | upper}}', saleCtx)).toBe('SITI AMINAH');
    expect(interpolate('{{member.name | lower}}', saleCtx)).toBe('siti aminah');
    expect(interpolate('{{tx.created_at | date:dd-MM-yyyy HH.mm}}', saleCtx)).toBe(
      '01-01-2027 14.30',
    );
    expect(interpolate('{{v | signed}}', { store: {}, flags: {}, tx: {} }, { v: 5000 })).toBe(
      '+5.000',
    );
    expect(interpolate('{{v | signed}}', { store: {}, flags: {}, tx: {} }, { v: -5000 })).toBe(
      '-5.000',
    );
    expect(interpolate('{{v | signed}}', { store: {}, flags: {}, tx: {} }, { v: 0 })).toBe('0');
  });

  it('normalizes null string comparisons safely', () => {
    const ctx = { store: { outlet_name: null }, flags: {} };
    expect(evaluateCondition("store.outlet_name == ''", ctx).result).toBe(true);
    expect(evaluateCondition("store.outlet_name != ''", ctx).result).toBe(false);
  });

  it('supports boolean operators, numeric comparisons, and parentheses', () => {
    expect(
      evaluateCondition('flags.has_member && (tx.total > 40000 || tx.total == 1)', saleCtx).result,
    ).toBe(true);
    expect(
      evaluateCondition('!flags.has_member_points && flags.has_points_earned', saleCtx).result,
    ).toBe(false);
    expect(
      evaluateCondition('item.qty > 1 && !item.is_free', saleCtx, {
        item: { qty: 2, is_free: false },
      }).result,
    ).toBe(true);
  });

  it('returns false without throwing on invalid or unsafe expressions', () => {
    const evalRes = evaluateCondition('process.exit(1)', saleCtx);
    expect(evalRes.result).toBe(false);
    expect(evalRes.error).not.toBeNull();

    expect(evaluateCondition('flags.has_member &&', saleCtx).result).toBe(false);
  });

  it('warns when repeat band.when references item.* or custom alias', () => {
    const warn1 = validateConditionSyntax('item.is_free', { disallowPrefixes: ['item'] });
    expect(warn1.valid).toBe(true);
    expect(warn1.warning).toContain('item.is_free');

    const warn2 = validateConditionSyntax('row.qty > 0', { disallowPrefixes: ['item', 'row'] });
    expect(warn2.warning).toContain('row.qty');
  });

  it('extracts placeholders and describes known conditions', () => {
    const tokens = extractPlaceholders('TOTAL {{tx.total | num}} ({{member.name | upper}})');
    expect(tokens.map((t) => ({ path: t.path, filter: t.filter }))).toEqual([
      { path: 'tx.total', filter: 'num' },
      { path: 'member.name', filter: 'upper' },
    ]);
    expect(describeCondition('flags.has_member')).toBe('Ada Member');
  });
});
