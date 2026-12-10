import { useHotkeys } from 'react-hotkeys-hook';
import type { TableEditMode } from '@/components/inventory/useTableNavigation';

interface PembelianShortcutsProps {
  items: any[];
  setSelectedIndex: React.Dispatch<React.SetStateAction<number | null>>;
  setEditMode: (mode: TableEditMode) => void;
  setEditValue: (value: number) => void;
  removeItem: (id: string) => void;
  selectedIndex: number | null;
  setShowResetConfirm: (show: boolean) => void;
  handleSimpan: () => void;
  submitting: boolean;
  canViewHpp?: boolean;
  enabled?: boolean;
}

export function usePembelianShortcuts({
  items,
  setSelectedIndex,
  setEditMode,
  setEditValue,
  removeItem,
  selectedIndex,
  setShowResetConfirm,
  handleSimpan,
  submitting,
  canViewHpp = true,
  enabled = true,
}: PembelianShortcutsProps) {
  useHotkeys('f2', (e) => {
    e.preventDefault();
    if (items.length > 0) {
      setSelectedIndex(0);
      setEditMode('qty');
      setEditValue(items[0].qty);
    }
  }, { enableOnFormTags: true, enabled }, [items, enabled, setSelectedIndex, setEditMode, setEditValue]);

  useHotkeys('f3', (e) => {
    e.preventDefault();
    if (items.length > 0) {
      setSelectedIndex(0);
      setEditMode('harga');
      setEditValue(items[0].harga_beli || 0);
    }
  }, { enableOnFormTags: true, enabled }, [items, enabled, setSelectedIndex, setEditMode, setEditValue]);

  useHotkeys('f4', (e) => {
    e.preventDefault();
    if (items.length > 0) {
      setSelectedIndex(0);
      setEditMode('harga_jual');
      setEditValue(items[0].harga_jual || 0);
    }
  }, { enableOnFormTags: true, enabled }, [items, enabled, setSelectedIndex, setEditMode, setEditValue]);

  useHotkeys('f7', (e) => {
    e.preventDefault();
    if (!canViewHpp || items.length === 0) return;
    const targetIdx = selectedIndex !== null && items[selectedIndex] ? selectedIndex : 0;
    const targetItem = items[targetIdx];
    setSelectedIndex(targetIdx);
    setEditMode('diskon');
    setEditValue(
      targetItem.diskon_mode === 'persen'
        ? targetItem.diskon_persen || 0
        : targetItem.diskon || 0,
    );
  }, { enableOnFormTags: true, enabled }, [items, selectedIndex, canViewHpp, enabled, setSelectedIndex, setEditMode, setEditValue]);

  useHotkeys('delete', (e) => {
    e.preventDefault();
    if (selectedIndex !== null && items[selectedIndex]) {
      removeItem(items[selectedIndex].lineId ?? items[selectedIndex].id);
      setSelectedIndex((prev) => (prev === null ? null : Math.max(0, prev - 1)));
    }
  }, { enableOnFormTags: true, enabled }, [items, selectedIndex, enabled, removeItem, setSelectedIndex]);

  useHotkeys('escape', (e) => {
    e.preventDefault();
    setEditMode(null);
    setSelectedIndex(null);
  }, { enableOnFormTags: true, enabled }, [enabled, setEditMode, setSelectedIndex]);

  useHotkeys('f6', (e) => {
    e.preventDefault();
    setShowResetConfirm(true);
  }, { enableOnFormTags: true, enabled }, [enabled, setShowResetConfirm]);

  useHotkeys('f9', (e) => {
    e.preventDefault();
    if (e.repeat) return;
    if (items.length > 0 && !submitting) {
      handleSimpan();
    }
  }, { enableOnFormTags: true, enabled }, [items, submitting, enabled, handleSimpan]);
}
