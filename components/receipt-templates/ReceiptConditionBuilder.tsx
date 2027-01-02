'use client';

import React, { useMemo, useRef, useState } from 'react';
import { IconAlertTriangle, IconPlus, IconTrash } from '@tabler/icons-react';
import {
  getConditionPresets,
  getReceiptFields,
  type ReceiptType,
} from '@/lib/receipt-template/schema';
import {
  validateConditionSyntax,
  type ReceiptDataContext,
} from '@/lib/receipt-template/evaluator';
import { ReceiptVariablePicker } from './ReceiptVariablePicker';

type BuilderMode = 'preset' | 'builder' | 'advanced';
type CompareOp = '==' | '!=' | '>' | '>=' | '<' | '<=';

interface RuleClause {
  id: string;
  field: string;
  op: CompareOp;
  value: string;
  join: '&&' | '||';
}

const COMPARE_OPS: CompareOp[] = ['==', '!=', '>', '>=', '<', '<='];

function formatClauseExpr(clause: RuleClause, dataType?: string): string {
  const field = clause.field.trim();
  if (!field) return '';
  const trimmedVal = clause.value.trim();

  if (dataType === 'boolean') {
    if (trimmedVal === 'true' && clause.op === '==') return field;
    if (trimmedVal === 'false' && clause.op === '==') return `!${field}`;
    return `${field} ${clause.op} ${trimmedVal === 'false' ? 'false' : 'true'}`;
  }

  if (dataType === 'number' || (/^-?\d+(\.\d+)?$/.test(trimmedVal) && trimmedVal !== '')) {
    const numStr = /^-?\d+(\.\d+)?$/.test(trimmedVal) ? trimmedVal : '0';
    return `${field} ${clause.op} ${numStr}`;
  }

  const escaped = trimmedVal.replace(/'/g, "\\'");
  return `${field} ${clause.op} '${escaped}'`;
}

export interface ReceiptConditionBuilderProps {
  value: string;
  onChange: (nextExpr: string) => void;
  receiptType: ReceiptType;
  includeItemFields?: boolean;
  itemAlias?: string;
  isBandCondition?: boolean;
  sampleContext: ReceiptDataContext;
}

export function ReceiptConditionBuilder({
  value,
  onChange,
  receiptType,
  includeItemFields = false,
  itemAlias = 'item',
  isBandCondition = false,
  sampleContext,
}: ReceiptConditionBuilderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const presets = useMemo(
    () => getConditionPresets(receiptType, { includeItemFields, itemAlias }),
    [receiptType, includeItemFields, itemAlias],
  );
  const fields = useMemo(
    () => getReceiptFields(receiptType, { includeItemFields, itemAlias }),
    [receiptType, includeItemFields, itemAlias],
  );

  const matchedPreset = useMemo(
    () => presets.find((p) => p.expr === value.trim()),
    [presets, value],
  );

  const [mode, setMode] = useState<BuilderMode>(() => (value.trim() && !matchedPreset ? 'advanced' : 'preset'));
  const [clauses, setClauses] = useState<RuleClause[]>([
    {
      id: 'c-0',
      field: fields[0]?.path ?? 'flags.has_member',
      op: '!=',
      value: '',
      join: '&&',
    },
  ]);

  const disallowPrefixes = useMemo(
    () => (isBandCondition && receiptType !== 'SHIFT_REPORT' ? ['item', itemAlias || 'item'] : undefined),
    [isBandCondition, receiptType, itemAlias],
  );

  const validation = useMemo(
    () => validateConditionSyntax(value, { disallowPrefixes }),
    [value, disallowPrefixes],
  );

  const applyClauses = (nextClauses: RuleClause[]) => {
    setClauses(nextClauses);
    const expr = nextClauses
      .map((c, idx) => {
        const meta = fields.find((f) => f.path === c.field);
        const part = formatClauseExpr(c, meta?.dataType);
        if (!part) return '';
        return idx === 0 ? part : `${c.join} ${part}`;
      })
      .filter(Boolean)
      .join(' ');
    onChange(expr);
  };

  const insertAtCursor = (token: string) => {
    const el = inputRef.current;
    if (!el) {
      onChange(value ? `${value} ${token}` : token);
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const next = `${value.slice(0, start)}${token}${value.slice(end)}`;
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  };

  return (
    <div className="space-y-2 rounded-lg border border-neutral-200 bg-neutral-50/70 p-2.5 dark:border-neutral-800 dark:bg-neutral-950/40">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-neutral-700 dark:text-neutral-300">
          Tampil Bersyarat (IF)
        </span>
        <div className="inline-flex rounded-md border border-neutral-200 bg-white p-0.5 text-[10px] dark:border-neutral-700 dark:bg-neutral-900">
          {(
            [
              { id: 'preset', label: 'Preset' },
              { id: 'builder', label: 'Builder' },
              { id: 'advanced', label: 'Ekspresi' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMode(tab.id)}
              className={`rounded px-1.5 py-0.5 font-medium transition-colors ${
                mode === tab.id
                  ? 'bg-indigo-600 text-white'
                  : 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {mode === 'preset' && (
        <select
          value={matchedPreset ? matchedPreset.expr : '__custom__'}
          onChange={(e) => {
            if (e.target.value === '__custom__') {
              setMode('advanced');
              return;
            }
            onChange(e.target.value);
          }}
          className="w-full rounded-md border border-neutral-200 bg-white px-2 py-1.5 text-xs text-neutral-900 focus:border-indigo-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
        >
          {presets.map((p) => (
            <option key={p.id} value={p.expr}>
              {p.label}
            </option>
          ))}
          {!matchedPreset && value.trim() && (
            <option value="__custom__">Kustom: {value}</option>
          )}
        </select>
      )}

      {mode === 'builder' && (
        <div className="space-y-1.5">
          {clauses.map((clause, idx) => {
            const fieldMeta = fields.find((f) => f.path === clause.field);
            return (
              <div key={clause.id} className="space-y-1">
                {idx > 0 && (
                  <div className="flex items-center gap-1">
                    <select
                      value={clause.join}
                      onChange={(e) => {
                        const next = clauses.map((c) =>
                          c.id === clause.id
                            ? { ...c, join: e.target.value as '&&' | '||' }
                            : c,
                        );
                        applyClauses(next);
                      }}
                      className="rounded border border-neutral-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:border-neutral-700 dark:bg-neutral-900 dark:text-indigo-300"
                    >
                      <option value="&&">DAN (&&)</option>
                      <option value="||">ATAU (||)</option>
                    </select>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-1">
                  <select
                    value={clause.field}
                    onChange={(e) => {
                      const nextField = fields.find((f) => f.path === e.target.value);
                      const next = clauses.map((c) =>
                        c.id === clause.id
                          ? {
                              ...c,
                              field: e.target.value,
                              op: nextField?.dataType === 'boolean' ? '==' : c.op,
                              value: nextField?.dataType === 'boolean' ? 'true' : '',
                            }
                          : c,
                      );
                      applyClauses(next);
                    }}
                    className="min-w-0 flex-1 rounded border border-neutral-200 bg-white px-1.5 py-1 text-[11px] dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                  >
                    {fields.map((f) => (
                      <option key={f.path} value={f.path}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={clause.op}
                    onChange={(e) => {
                      const next = clauses.map((c) =>
                        c.id === clause.id
                          ? { ...c, op: e.target.value as CompareOp }
                          : c,
                      );
                      applyClauses(next);
                    }}
                    className="w-14 rounded border border-neutral-200 bg-white px-1 py-1 font-mono text-[11px] dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                  >
                    {COMPARE_OPS.map((op) => (
                      <option key={op} value={op}>
                        {op}
                      </option>
                    ))}
                  </select>
                  {fieldMeta?.dataType === 'boolean' ? (
                    <select
                      value={clause.value || 'true'}
                      onChange={(e) => {
                        const next = clauses.map((c) =>
                          c.id === clause.id ? { ...c, value: e.target.value } : c,
                        );
                        applyClauses(next);
                      }}
                      className="w-20 rounded border border-neutral-200 bg-white px-1.5 py-1 text-[11px] dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                    >
                      <option value="true">Ya</option>
                      <option value="false">Tidak</option>
                    </select>
                  ) : (
                    <input
                      type={fieldMeta?.dataType === 'number' ? 'number' : 'text'}
                      value={clause.value}
                      onChange={(e) => {
                        const next = clauses.map((c) =>
                          c.id === clause.id ? { ...c, value: e.target.value } : c,
                        );
                        applyClauses(next);
                      }}
                      placeholder={fieldMeta?.dataType === 'number' ? '0' : 'kosong'}
                      className="w-24 rounded border border-neutral-200 bg-white px-1.5 py-1 text-[11px] dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                    />
                  )}
                  {clauses.length > 1 && (
                    <button
                      type="button"
                      onClick={() => applyClauses(clauses.filter((c) => c.id !== clause.id))}
                      className="rounded p-1 text-neutral-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                      aria-label="Hapus aturan kondisi"
                    >
                      <IconTrash size={12} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          <div className="flex items-center justify-between pt-0.5">
            <button
              type="button"
              onClick={() =>
                applyClauses([
                  ...clauses,
                  {
                    id: `c-${Date.now()}`,
                    field: fields[0]?.path ?? 'flags.has_member',
                    op: '==',
                    value: fields[0]?.dataType === 'boolean' ? 'true' : '',
                    join: '&&',
                  },
                ])
              }
              className="inline-flex items-center gap-1 text-[10px] font-medium text-indigo-600 hover:underline dark:text-indigo-400"
            >
              <IconPlus size={11} /> Tambah aturan
            </button>
            {value && (
              <button
                type="button"
                onClick={() => onChange('')}
                className="text-[10px] text-neutral-500 hover:text-rose-600"
              >
                Reset (selalu tampil)
              </button>
            )}
          </div>
        </div>
      )}

      {mode === 'advanced' && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-end">
            <ReceiptVariablePicker
              receiptType={receiptType}
              includeItemFields={includeItemFields}
              itemAlias={itemAlias}
              mode="expression"
              sampleContext={sampleContext}
              onInsert={insertAtCursor}
              buttonLabel="Sisip Field"
              compact
            />
          </div>
          <input
            ref={inputRef}
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="Contoh: flags.has_member && tx.total > 0"
            className="w-full rounded-md border border-neutral-200 bg-white px-2 py-1.5 font-mono text-[11px] text-neutral-900 focus:border-indigo-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
          />
        </div>
      )}

      {value.trim() && mode !== 'advanced' && (
        <p className="truncate font-mono text-[10px] text-neutral-500 dark:text-neutral-400">
          when: <span className="text-neutral-700 dark:text-neutral-300">{value}</span>
        </p>
      )}

      {!validation.valid && validation.error && (
        <p className="flex items-start gap-1 text-[10px] text-rose-600 dark:text-rose-400">
          <IconAlertTriangle size={12} className="mt-0.5 shrink-0" />
          <span>{validation.error}</span>
        </p>
      )}
      {validation.valid && validation.warning && (
        <p className="flex items-start gap-1 text-[10px] text-amber-700 dark:text-amber-300">
          <IconAlertTriangle size={12} className="mt-0.5 shrink-0" />
          <span>{validation.warning}</span>
        </p>
      )}
    </div>
  );
}
