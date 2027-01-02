'use client';

import React, { useMemo, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  IconAlignLeft,
  IconChevronDown,
  IconChevronRight,
  IconCoins,
  IconColumns,
  IconGripVertical,
  IconLineDashed,
  IconPhoto,
  IconPlus,
  IconQrcode,
  IconScissors,
  IconSpacingVertical,
  IconTrash,
  IconCopy,
  IconLayoutRows,
} from '@tabler/icons-react';
import {
  ELEMENT_TYPES,
  ELEMENT_TYPE_LABELS,
  FIELD_GROUP_META,
  createDefaultElement,
  findReceiptFieldLabel,
  type ReceiptBand,
  type ReceiptElement,
  type ReceiptElementType,
  type ReceiptTemplateDoc,
  type ReceiptType,
} from '@/lib/receipt-template/schema';
import { describeCondition, extractPlaceholders } from '@/lib/receipt-template/evaluator';

const ELEMENT_ICONS: Record<ReceiptElementType, React.ElementType> = {
  text: IconAlignLeft,
  lr: IconColumns,
  divider: IconLineDashed,
  spacer: IconSpacingVertical,
  image: IconPhoto,
  qrcode: IconQrcode,
  qr_footer: IconLayoutRows,
  cut: IconScissors,
  open_drawer: IconCoins,
};

function renderWithTokenChips(text: string | undefined, receiptType: ReceiptType): React.ReactNode {
  if (!text) return <span className="italic text-neutral-400">(kosong)</span>;
  const tokens = extractPlaceholders(text);
  if (tokens.length === 0) return text;

  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  tokens.forEach((tok, idx) => {
    if (tok.start > cursor) {
      nodes.push(<span key={`t-${idx}`}>{text.slice(cursor, tok.start)}</span>);
    }
    const meta = findReceiptFieldLabel(tok.path, receiptType);
    const groupMeta = meta ? FIELD_GROUP_META[meta.group] : FIELD_GROUP_META.tx;
    nodes.push(
      <span
        key={`tok-${idx}`}
        title={tok.raw}
        className={`mx-0.5 inline-flex items-center rounded border px-1 py-0 text-[9px] font-semibold ${groupMeta.chipClass}`}
      >
        {meta ? meta.label : tok.path}
        {tok.filter ? ` · ${tok.filter}` : ''}
      </span>,
    );
    cursor = tok.end;
  });
  if (cursor < text.length) {
    nodes.push(<span key="tail">{text.slice(cursor)}</span>);
  }
  return nodes;
}

function getElementSummary(el: ReceiptElement, receiptType: ReceiptType): React.ReactNode {
  switch (el.type) {
    case 'text':
      return renderWithTokenChips(el.value, receiptType);
    case 'lr':
      return (
        <span className="inline-flex flex-wrap items-center gap-1">
          <span>{renderWithTokenChips(el.left, receiptType)}</span>
          <span className="text-neutral-400">↔</span>
          <span>{renderWithTokenChips(el.right, receiptType)}</span>
        </span>
      );
    case 'divider':
      return <span className="font-mono text-neutral-500">{(el.char ?? '-').repeat(12)}</span>;
    case 'spacer':
      return `${typeof el.lines === 'number' ? el.lines : 1} baris kosong`;
    case 'image':
      return el.logo_name?.trim() || 'Logo default toko (fallback)';
    case 'qrcode':
      return renderWithTokenChips(el.value ?? el.qr, receiptType);
    case 'qr_footer':
      return (
        <span>
          QR {renderWithTokenChips(el.qr, receiptType)} +{' '}
          {Array.isArray(el.lines) ? el.lines.length : 0} baris
        </span>
      );
    case 'cut':
      return el.mode === 'partial' ? 'Partial cut' : 'Full cut';
    case 'open_drawer':
      return 'Pulse laci kas (runtime guarded)';
  }
}

interface PaletteItemProps {
  type: ReceiptElementType;
  onQuickAdd: (type: ReceiptElementType) => void;
}

function PaletteItem({ type, onQuickAdd }: PaletteItemProps) {
  const Icon = ELEMENT_ICONS[type];
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `palette:${type}`,
    data: { kind: 'palette', elementType: type },
  });

  return (
    <button
      ref={setNodeRef}
      type="button"
      onClick={() => onQuickAdd(type)}
      {...attributes}
      {...listeners}
      className={`inline-flex w-full cursor-grab items-center gap-1.5 truncate rounded-lg border border-neutral-200 bg-white px-2 py-1.5 text-[11px] font-medium text-neutral-700 shadow-xs transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700 active:cursor-grabbing dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-brand-700 dark:hover:bg-brand-950/50 ${
        isDragging ? 'opacity-40' : ''
      }`}
      title="Seret ke band atau klik untuk menambah"
    >
      <Icon size={13} stroke={1.7} />
      <span>{ELEMENT_TYPE_LABELS[type]}</span>
    </button>
  );
}

interface SortableElementRowProps {
  id: string;
  bandIndex: number;
  elementIndex: number;
  element: ReceiptElement;
  receiptType: ReceiptType;
  isSelected: boolean;
  onSelect: () => void;
  onHover: (hover: boolean) => void;
  onDelete: () => void;
  onDuplicate: () => void;
}

function SortableElementRow({
  id,
  bandIndex,
  elementIndex,
  element,
  receiptType,
  isSelected,
  onSelect,
  onHover,
  onDelete,
  onDuplicate,
}: SortableElementRowProps) {
  const Icon = ELEMENT_ICONS[element.type];
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    data: { kind: 'element', bandIndex, elementIndex },
  });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      className={`group flex items-start gap-1.5 rounded-lg border px-2 py-1.5 text-xs transition-colors ${
        isSelected
          ? 'border-brand-500 bg-brand-50/70 ring-1 ring-brand-500/30 dark:border-brand-500 dark:bg-brand-950/40'
          : 'border-neutral-200 bg-white hover:border-neutral-300 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-700'
      } ${isDragging ? 'opacity-40' : ''}`}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        className="mt-0.5 cursor-grab touch-none rounded p-0.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 active:cursor-grabbing dark:hover:bg-neutral-800"
        aria-label={`Seret elemen ${ELEMENT_TYPE_LABELS[element.type]}`}
      >
        <IconGripVertical size={13} />
      </button>

      <button
        type="button"
        onClick={onSelect}
        className="min-w-0 flex-1 text-left"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-wide text-neutral-500 uppercase dark:text-neutral-400">
            <Icon size={11} />
            {ELEMENT_TYPE_LABELS[element.type]}
          </span>
          {element.bold && (
            <span className="rounded bg-neutral-200 px-1 text-[9px] font-bold text-neutral-700 dark:bg-neutral-700 dark:text-neutral-200">
              B
            </span>
          )}
          {element.size && element.size !== '1x1' && (
            <span className="rounded bg-neutral-200 px-1 text-[9px] font-mono text-neutral-700 dark:bg-neutral-700 dark:text-neutral-200">
              {element.size}
            </span>
          )}
          {element.when?.trim() && (
            <span
              title={`when: ${element.when}`}
              className="rounded border border-amber-300 bg-amber-50 px-1 py-0 text-[9px] font-semibold text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
            >
              IF: {describeCondition(element.when)}
            </span>
          )}
        </div>
        <div className="mt-0.5 truncate text-[11px] text-neutral-800 dark:text-neutral-200">
          {getElementSummary(element, receiptType)}
        </div>
      </button>

      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
        <button
          type="button"
          onClick={onDuplicate}
          className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800"
          title="Duplikasi elemen"
          aria-label="Duplikasi elemen"
        >
          <IconCopy size={12} />
        </button>
        <button
          type="button"
          onClick={onDelete}
          className="rounded p-1 text-neutral-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
          title="Hapus elemen"
          aria-label="Hapus elemen"
        >
          <IconTrash size={12} />
        </button>
      </div>
    </div>
  );
}

interface EmptyBandDropZoneProps {
  bandIndex: number;
}

function EmptyBandDropZone({ bandIndex }: EmptyBandDropZoneProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: `band-drop:${bandIndex}`,
    data: { kind: 'band-drop', bandIndex },
  });
  return (
    <div
      ref={setNodeRef}
      className={`rounded-lg border border-dashed px-3 py-4 text-center text-[11px] transition-colors ${
        isOver
          ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300'
          : 'border-neutral-300 text-neutral-400 dark:border-neutral-700'
      }`}
    >
      Seret blok elemen dari Palette ke sini
    </div>
  );
}

interface SortableBandCardProps {
  band: ReceiptBand;
  bandIndex: number;
  receiptType: ReceiptType;
  isBandSelected: boolean;
  selectedElementIndex: number | null;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSelectBand: () => void;
  onSelectElement: (elIndex: number) => void;
  onHoverElement: (elIndex: number | null) => void;
  onDeleteElement: (elIndex: number) => void;
  onDuplicateElement: (elIndex: number) => void;
}

function SortableBandCard({
  band,
  bandIndex,
  receiptType,
  isBandSelected,
  selectedElementIndex,
  collapsed,
  onToggleCollapse,
  onSelectBand,
  onSelectElement,
  onHoverElement,
  onDeleteElement,
  onDuplicateElement,
}: SortableBandCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: `band:${bandIndex}`,
    data: { kind: 'band', bandIndex },
  });

  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: `band-container:${bandIndex}`,
    data: { kind: 'band-drop', bandIndex },
  });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const elementIds = band.elements.map((_, i) => `el:${bandIndex}:${i}`);

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`overflow-hidden rounded-xl border transition-colors ${
        isBandSelected && selectedElementIndex === null
          ? 'border-brand-500 ring-1 ring-brand-500/30'
          : isOver
            ? 'border-brand-400'
            : 'border-neutral-200 dark:border-neutral-800'
      } bg-neutral-50/80 dark:bg-neutral-950/60 ${isDragging ? 'opacity-40' : ''}`}
    >
      <div className="flex items-center gap-1.5 border-b border-neutral-200/80 bg-white px-2.5 py-2 dark:border-neutral-800 dark:bg-neutral-900">
        <button
          type="button"
          {...attributes}
          {...listeners}
          className="cursor-grab touch-none rounded p-0.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 active:cursor-grabbing dark:hover:bg-neutral-800"
          aria-label={`Seret band ${band.name}`}
        >
          <IconGripVertical size={14} />
        </button>

        <button
          type="button"
          onClick={onToggleCollapse}
          className="rounded p-0.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800"
          aria-label={collapsed ? 'Bentangkan band' : 'Ciutkan band'}
        >
          {collapsed ? <IconChevronRight size={14} /> : <IconChevronDown size={14} />}
        </button>

        <button
          type="button"
          onClick={onSelectBand}
          className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 text-left"
        >
          <span className="text-xs font-bold text-neutral-900 dark:text-white">{band.name}</span>
          <span
            className={`rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase ${
              band.kind === 'repeat'
                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400'
            }`}
          >
            {band.kind === 'repeat' ? `Repeat: ${band.source ?? 'items'}` : 'Static'}
          </span>
          {band.when?.trim() && (
            <span
              title={`when: ${band.when}`}
              className="rounded border border-amber-300 bg-amber-50 px-1 py-0 text-[9px] font-semibold text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
            >
              IF: {describeCondition(band.when)}
            </span>
          )}
          <span className="ml-auto text-[10px] text-neutral-400">
            {band.elements.length} elemen
          </span>
        </button>
      </div>

      {!collapsed && (
        <div ref={setDropRef} className="space-y-1.5 p-2">
          <SortableContext items={elementIds} strategy={verticalListSortingStrategy}>
            {band.elements.length === 0 ? (
              <EmptyBandDropZone bandIndex={bandIndex} />
            ) : (
              band.elements.map((el, elIdx) => (
                <SortableElementRow
                  key={elementIds[elIdx]}
                  id={elementIds[elIdx]}
                  bandIndex={bandIndex}
                  elementIndex={elIdx}
                  element={el}
                  receiptType={receiptType}
                  isSelected={isBandSelected && selectedElementIndex === elIdx}
                  onSelect={() => onSelectElement(elIdx)}
                  onHover={(hover) => onHoverElement(hover ? elIdx : null)}
                  onDelete={() => onDeleteElement(elIdx)}
                  onDuplicate={() => onDuplicateElement(elIdx)}
                />
              ))
            )}
          </SortableContext>
        </div>
      )}
    </div>
  );
}

export interface ReceiptDnDDesignerProps {
  doc: ReceiptTemplateDoc;
  selectedBandIndex: number | null;
  selectedElementIndex: number | null;
  onChange: (nextDoc: ReceiptTemplateDoc) => void;
  onSelect: (bandIndex: number | null, elementIndex: number | null) => void;
  onHover: (target: { bandIndex: number; elementIndex: number } | null) => void;
  onDeleteElement: (bandIndex: number, elementIndex: number) => void;
  onDuplicateElement: (bandIndex: number, elementIndex: number) => void;
}

export function ReceiptDnDDesigner({
  doc,
  selectedBandIndex,
  selectedElementIndex,
  onChange,
  onSelect,
  onHover,
  onDeleteElement,
  onDuplicateElement,
}: ReceiptDnDDesignerProps) {
  const [collapsedMap, setCollapsedMap] = useState<Record<number, boolean>>({});
  const [paletteCollapsed, setPaletteCollapsed] = useState(false);
  const [activeDragLabel, setActiveDragLabel] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const bandIds = useMemo(() => doc.bands.map((_, i) => `band:${i}`), [doc.bands]);

  const handleQuickAdd = (type: ReceiptElementType) => {
    const targetBandIdx =
      selectedBandIndex !== null && selectedBandIndex >= 0 && selectedBandIndex < doc.bands.length
        ? selectedBandIndex
        : 0;
    const newEl = createDefaultElement(type);
    const nextBands = doc.bands.map((b, idx) =>
      idx === targetBandIdx ? { ...b, elements: [...b.elements, newEl] } : b,
    );
    onChange({ ...doc, bands: nextBands });
    onSelect(targetBandIdx, nextBands[targetBandIdx].elements.length - 1);
  };

  const handleAddBand = (kind: 'static' | 'repeat') => {
    const newBand: ReceiptBand =
      kind === 'repeat'
        ? {
            name: `items_${doc.bands.length + 1}`,
            kind: 'repeat',
            source: 'items',
            as: 'item',
            elements: [createDefaultElement('text')],
          }
        : {
            name: `section_${doc.bands.length + 1}`,
            kind: 'static',
            elements: [createDefaultElement('text')],
          };
    const nextBands = [...doc.bands, newBand];
    onChange({ ...doc, bands: nextBands });
    onSelect(nextBands.length - 1, null);
  };

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as
      | { kind: 'palette'; elementType: ReceiptElementType }
      | { kind: 'band'; bandIndex: number }
      | { kind: 'element'; bandIndex: number; elementIndex: number }
      | undefined;

    if (!data) return;
    if (data.kind === 'palette') {
      setActiveDragLabel(`+ ${ELEMENT_TYPE_LABELS[data.elementType]}`);
    } else if (data.kind === 'band') {
      setActiveDragLabel(`Band: ${doc.bands[data.bandIndex]?.name ?? ''}`);
    } else if (data.kind === 'element') {
      const el = doc.bands[data.bandIndex]?.elements[data.elementIndex];
      setActiveDragLabel(el ? ELEMENT_TYPE_LABELS[el.type] : 'Elemen');
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDragLabel(null);
    const { active, over } = event;
    if (!over) return;

    const activeData = active.data.current as
      | { kind: 'palette'; elementType: ReceiptElementType }
      | { kind: 'band'; bandIndex: number }
      | { kind: 'element'; bandIndex: number; elementIndex: number }
      | undefined;

    const overData = over.data.current as
      | { kind: 'band'; bandIndex: number }
      | { kind: 'band-drop'; bandIndex: number }
      | { kind: 'element'; bandIndex: number; elementIndex: number }
      | undefined;

    if (!activeData || !overData) return;

    // 1. Reorder bands
    if (activeData.kind === 'band') {
      const fromIdx = activeData.bandIndex;
      const toIdx = overData.bandIndex;
      if (fromIdx === toIdx) return;
      const nextBands = arrayMove(doc.bands, fromIdx, toIdx);
      onChange({ ...doc, bands: nextBands });
      onSelect(toIdx, null);
      return;
    }

    // 2. Drop new element from palette into band
    if (activeData.kind === 'palette') {
      const targetBandIdx = overData.bandIndex;
      const newEl = createDefaultElement(activeData.elementType);
      const nextBands = doc.bands.map((b, idx) => {
        if (idx !== targetBandIdx) return b;
        const els = [...b.elements];
        const insertAt = overData.kind === 'element' ? overData.elementIndex : els.length;
        els.splice(insertAt, 0, newEl);
        return { ...b, elements: els };
      });
      const insertedIdx =
        overData.kind === 'element'
          ? overData.elementIndex
          : nextBands[targetBandIdx].elements.length - 1;
      onChange({ ...doc, bands: nextBands });
      onSelect(targetBandIdx, insertedIdx);
      return;
    }

    // 3. Move element within same band or across bands
    if (activeData.kind === 'element') {
      const fromBand = activeData.bandIndex;
      const fromEl = activeData.elementIndex;
      const toBand = overData.bandIndex;

      if (fromBand === toBand) {
        if (overData.kind !== 'element') return;
        const toEl = overData.elementIndex;
        if (fromEl === toEl) return;
        const nextBands = doc.bands.map((b, idx) =>
          idx === fromBand ? { ...b, elements: arrayMove(b.elements, fromEl, toEl) } : b,
        );
        onChange({ ...doc, bands: nextBands });
        onSelect(toBand, toEl);
        return;
      }

      const movingEl = doc.bands[fromBand]?.elements[fromEl];
      if (!movingEl) return;

      let insertedIndex = 0;
      const nextBands = doc.bands.map((b, idx) => {
        if (idx === fromBand) {
          return { ...b, elements: b.elements.filter((_, i) => i !== fromEl) };
        }
        if (idx === toBand) {
          const els = [...b.elements];
          insertedIndex = overData.kind === 'element' ? overData.elementIndex : els.length;
          els.splice(insertedIndex, 0, movingEl);
          return { ...b, elements: els };
        }
        return b;
      });
      onChange({ ...doc, bands: nextBands });
      onSelect(toBand, insertedIndex);
    }
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveDragLabel(null)}
    >
      <div className="space-y-3">
        {/* Element Palette (compact collapsible 2-col grid) */}
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-2 dark:border-neutral-800 dark:bg-neutral-950/60">
          <button
            type="button"
            aria-expanded={!paletteCollapsed}
            onClick={() => setPaletteCollapsed((v) => !v)}
            className="flex w-full items-center justify-between gap-2 rounded-md px-1 py-0.5 text-left transition-colors hover:bg-neutral-200/50 dark:hover:bg-neutral-800/50"
          >
            <span className="text-[10px] font-bold tracking-wider text-neutral-600 uppercase dark:text-neutral-300">
              Palette Elemen (Seret / Klik)
            </span>
            {paletteCollapsed ? (
              <IconChevronRight size={14} className="shrink-0 text-neutral-500" />
            ) : (
              <IconChevronDown size={14} className="shrink-0 text-neutral-500" />
            )}
          </button>
          {!paletteCollapsed && (
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {ELEMENT_TYPES.map((type) => (
                <PaletteItem key={type} type={type} onQuickAdd={handleQuickAdd} />
              ))}
            </div>
          )}
        </div>

        {/* Band list */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-neutral-700 dark:text-neutral-300">
              Daftar Band ({doc.bands.length}/20)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={doc.bands.length >= 20}
                onClick={() => handleAddBand('static')}
                className="inline-flex items-center gap-1 rounded-md border border-neutral-200 bg-white px-2 py-1 text-[11px] font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
              >
                <IconPlus size={12} /> Band Static
              </button>
              {doc.type !== 'SHIFT_REPORT' && (
                <button
                  type="button"
                  disabled={doc.bands.length >= 20}
                  onClick={() => handleAddBand('repeat')}
                  className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-40 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
                >
                  <IconPlus size={12} /> Band Repeat
                </button>
              )}
            </div>
          </div>

          <SortableContext items={bandIds} strategy={verticalListSortingStrategy}>
            <div className="space-y-2">
              {doc.bands.map((band, bandIdx) => (
                <SortableBandCard
                  key={bandIds[bandIdx]}
                  band={band}
                  bandIndex={bandIdx}
                  receiptType={doc.type}
                  isBandSelected={selectedBandIndex === bandIdx}
                  selectedElementIndex={selectedBandIndex === bandIdx ? selectedElementIndex : null}
                  collapsed={Boolean(collapsedMap[bandIdx])}
                  onToggleCollapse={() =>
                    setCollapsedMap((prev) => ({ ...prev, [bandIdx]: !prev[bandIdx] }))
                  }
                  onSelectBand={() => onSelect(bandIdx, null)}
                  onSelectElement={(elIdx) => onSelect(bandIdx, elIdx)}
                  onHoverElement={(elIdx) =>
                    onHover(elIdx === null ? null : { bandIndex: bandIdx, elementIndex: elIdx })
                  }
                  onDeleteElement={(elIdx) => onDeleteElement(bandIdx, elIdx)}
                  onDuplicateElement={(elIdx) => onDuplicateElement(bandIdx, elIdx)}
                />
              ))}
            </div>
          </SortableContext>
        </div>
      </div>

      <DragOverlay>
        {activeDragLabel ? (
          <div className="rounded-lg border border-brand-400 bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white shadow-lg">
            {activeDragLabel}
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
