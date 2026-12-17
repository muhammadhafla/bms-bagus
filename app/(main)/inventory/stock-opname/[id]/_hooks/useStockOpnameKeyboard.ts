import { useCallback } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';

export type OpnameTableColumn = 'phys' | 'reason' | 'note';

interface OpnameKeyboardItem {
  id: string;
  difference: number;
}

interface UseStockOpnameKeyboardProps {
  filteredItems: OpnameKeyboardItem[];
  selectedIndex: number | null;
  setSelectedIndex: React.Dispatch<React.SetStateAction<number | null>>;
  hasChanges: boolean;
  saving: boolean;
  deleting: boolean;
  enabled: boolean;
  searchFilter: string;
  focusSearchInput: () => void;
  onClearSearchFilter: () => void;
  onRequestDiscard: () => void;
  onSaveChanges: () => void;
  onSubmit: () => void;
  onDirectDeleteItem: (itemId: string, index: number) => void;
  onInfoToast: (message: string) => void;
}

export function getOpnameCellElementId(itemId: string, col: OpnameTableColumn): string {
  if (col === 'phys') return `input-phys-qty-desk-${itemId}`;
  if (col === 'reason') return `select-reason-desk-${itemId}`;
  return `input-note-desk-${itemId}`;
}

export function useStockOpnameKeyboard({
  filteredItems,
  selectedIndex,
  setSelectedIndex,
  hasChanges,
  saving,
  deleting,
  enabled,
  searchFilter,
  focusSearchInput,
  onClearSearchFilter,
  onRequestDiscard,
  onSaveChanges,
  onSubmit,
  onDirectDeleteItem,
  onInfoToast,
}: UseStockOpnameKeyboardProps) {
  const focusColumnAtRow = useCallback(
    (index: number, col: OpnameTableColumn): boolean => {
      const targetItem = filteredItems[index];
      if (!targetItem) return false;
      if (col === 'reason' && targetItem.difference === 0) return false;

      const el = document.getElementById(
        getOpnameCellElementId(targetItem.id, col),
      ) as HTMLElement | null;
      if (!el) return false;

      setSelectedIndex(index);
      el.scrollIntoView?.({ block: 'nearest' });
      el.focus();
      if ('select' in el && typeof (el as HTMLInputElement).select === 'function') {
        (el as HTMLInputElement).select();
      }
      return true;
    },
    [filteredItems, setSelectedIndex],
  );

  const findNearestReasonIndex = useCallback(
    (startIndex: number, direction: -1 | 1): number => {
      for (let i = startIndex + direction; i >= 0 && i < filteredItems.length; i += direction) {
        if (filteredItems[i].difference !== 0) {
          return i;
        }
      }
      return -1;
    },
    [filteredItems],
  );

  const findFirstReasonIndex = useCallback(
    (preferredIndex: number): number => {
      if (filteredItems.length === 0) return -1;
      for (let offset = 0; offset < filteredItems.length; offset++) {
        const idx = (preferredIndex + offset) % filteredItems.length;
        if (filteredItems[idx].difference !== 0) {
          return idx;
        }
      }
      return -1;
    },
    [filteredItems],
  );

  const handleCellKeyDown = useCallback(
    (
      e: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>,
      index: number,
      col: OpnameTableColumn,
    ) => {
      if (!enabled) return;

      if (e.key === 'Enter') {
        if (col === 'reason') {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.blur?.();
        setSelectedIndex(null);
        focusSearchInput();
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.blur?.();
        setSelectedIndex(null);
        return;
      }

      if (!e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        e.stopPropagation();
        if (filteredItems.length === 0) return;

        const dir = e.key === 'ArrowUp' ? -1 : 1;
        if (col === 'reason') {
          const nextIdx = findNearestReasonIndex(index, dir);
          if (nextIdx !== -1) {
            focusColumnAtRow(nextIdx, 'reason');
          }
          return;
        }

        const nextIdx = Math.max(0, Math.min(filteredItems.length - 1, index + dir));
        focusColumnAtRow(nextIdx, col);
        return;
      }

      if (e.key === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        const currentItem = filteredItems[index];
        if (!currentItem) return;

        const cols: OpnameTableColumn[] =
          currentItem.difference !== 0 ? ['phys', 'reason', 'note'] : ['phys', 'note'];
        const colPos = cols.indexOf(col);

        if (!e.shiftKey) {
          if (colPos >= 0 && colPos + 1 < cols.length) {
            focusColumnAtRow(index, cols[colPos + 1]);
          } else if (index + 1 < filteredItems.length) {
            focusColumnAtRow(index + 1, 'phys');
          } else {
            e.currentTarget.blur?.();
            setSelectedIndex(null);
            focusSearchInput();
          }
        } else {
          if (colPos > 0) {
            focusColumnAtRow(index, cols[colPos - 1]);
          } else if (index > 0) {
            focusColumnAtRow(index - 1, 'note');
          } else {
            e.currentTarget.blur?.();
            setSelectedIndex(null);
            focusSearchInput();
          }
        }
      }
    },
    [
      enabled,
      filteredItems,
      findNearestReasonIndex,
      focusColumnAtRow,
      focusSearchInput,
      setSelectedIndex,
    ],
  );

  useHotkeys(
    'f2',
    (e) => {
      e.preventDefault();
      if (filteredItems.length === 0) return;
      const targetIdx = selectedIndex !== null && filteredItems[selectedIndex] ? selectedIndex : 0;
      focusColumnAtRow(targetIdx, 'phys');
    },
    { enableOnFormTags: true, enabled },
    [filteredItems, selectedIndex, enabled, focusColumnAtRow],
  );

  useHotkeys(
    'f3',
    (e) => {
      e.preventDefault();
      if (filteredItems.length === 0) return;
      const preferredIdx =
        selectedIndex !== null && filteredItems[selectedIndex] ? selectedIndex : 0;
      const targetIdx = findFirstReasonIndex(preferredIdx);
      if (targetIdx === -1) {
        onInfoToast('Tidak ada barang berselisih untuk diisi alasannya');
        return;
      }
      focusColumnAtRow(targetIdx, 'reason');
    },
    { enableOnFormTags: true, enabled },
    [filteredItems, selectedIndex, enabled, findFirstReasonIndex, focusColumnAtRow, onInfoToast],
  );

  useHotkeys(
    'f4',
    (e) => {
      e.preventDefault();
      if (filteredItems.length === 0) return;
      const targetIdx = selectedIndex !== null && filteredItems[selectedIndex] ? selectedIndex : 0;
      focusColumnAtRow(targetIdx, 'note');
    },
    { enableOnFormTags: true, enabled },
    [filteredItems, selectedIndex, enabled, focusColumnAtRow],
  );

  useHotkeys(
    'f6',
    (e) => {
      e.preventDefault();
      if (!hasChanges || saving) return;
      onRequestDiscard();
    },
    { enableOnFormTags: true, enabled },
    [hasChanges, saving, enabled, onRequestDiscard],
  );

  useHotkeys(
    'f8',
    (e) => {
      e.preventDefault();
      if (saving) return;
      if (!hasChanges) {
        onInfoToast('Semua perubahan sudah tersimpan');
        return;
      }
      onSaveChanges();
    },
    { enableOnFormTags: true, enabled },
    [hasChanges, saving, enabled, onSaveChanges, onInfoToast],
  );

  useHotkeys(
    'f9',
    (e) => {
      e.preventDefault();
      if (e.repeat || saving) return;
      onSubmit();
    },
    { enableOnFormTags: true, enabled },
    [saving, enabled, onSubmit],
  );

  useHotkeys(
    'delete',
    (e) => {
      if (document.querySelector('[data-select-open="true"]')) return;
      const activeEl = document.activeElement as HTMLElement | null;
      if (
        activeEl?.closest('[data-opname-search]') ||
        activeEl?.closest('[data-opname-filter]') ||
        activeEl?.getAttribute('data-opname-col') === 'note'
      ) {
        return;
      }

      const rowAttr = activeEl
        ?.closest('[data-opname-row-index]')
        ?.getAttribute('data-opname-row-index');
      const domIndex = rowAttr !== null && rowAttr !== undefined ? Number(rowAttr) : null;
      const targetIndex =
        domIndex !== null && !Number.isNaN(domIndex) ? domIndex : selectedIndex;

      if (targetIndex !== null && filteredItems[targetIndex] && !saving && !deleting) {
        e.preventDefault();
        onDirectDeleteItem(filteredItems[targetIndex].id, targetIndex);
      }
    },
    { enableOnFormTags: true, enabled },
    [filteredItems, selectedIndex, saving, deleting, enabled, onDirectDeleteItem],
  );

  useHotkeys(
    'escape',
    (e) => {
      if (document.querySelector('[data-select-open="true"]')) return;
      const activeEl = document.activeElement as HTMLElement | null;
      if (activeEl?.closest('[data-opname-filter]')) {
        if (searchFilter) {
          e.preventDefault();
          onClearSearchFilter();
        } else {
          activeEl.blur?.();
        }
        return;
      }

      if (activeEl?.closest('[data-opname-table]') || selectedIndex !== null) {
        e.preventDefault();
        if (activeEl?.closest('[data-opname-table]')) {
          activeEl.blur?.();
        }
        setSelectedIndex(null);
      }
    },
    { enableOnFormTags: true, enabled },
    [selectedIndex, searchFilter, enabled, onClearSearchFilter, setSelectedIndex],
  );

  useHotkeys(
    'slash',
    (e) => {
      e.preventDefault();
      focusSearchInput();
    },
    { enableOnFormTags: false, enabled },
    [enabled, focusSearchInput],
  );

  return {
    focusColumnAtRow,
    handleCellKeyDown,
  };
}
