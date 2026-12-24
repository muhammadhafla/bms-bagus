'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { usePathname } from 'next/navigation';
import { ConfirmDialog } from './ConfirmDialog';

export interface ConfirmOptions {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  /** Opsional: bila diberikan, dialog tetap terbuka dengan isLoading=true sampai Promise selesai. */
  onConfirm?: () => Promise<void> | void;
  /** Opsional: tetap tampilkan dialog jika onConfirm melempar error (default: false). */
  keepOpenOnError?: boolean;
}

export type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmActionContext = createContext<ConfirmFn | null>(null);
const ConfirmStateContext = createContext<boolean | null>(null);

/**
 * Provider tunggal untuk dialog konfirmasi imperatif berbasis Promise.
 * Memisahkan action context dan state context agar komponen yang hanya
 * memanggil `useConfirm()` tidak ikut re-render saat dialog dibuka/ditutup.
 */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [prevPathname, setPrevPathname] = useState(pathname);

  const activeRef = useRef(false);
  const isLoadingRef = useRef(false);
  const resolverRef = useRef<((value: boolean) => void) | null>(null);
  const optionsRef = useRef<ConfirmOptions | null>(null);

  if (pathname !== prevPathname) {
    setPrevPathname(pathname);
    if (options !== null && !isLoading) {
      setOptions(null);
    }
  }

  useEffect(() => {
    isLoadingRef.current = isLoading;
  }, [isLoading]);

  useEffect(() => {
    if (options === null && activeRef.current && !isLoadingRef.current) {
      const resolve = resolverRef.current;
      resolverRef.current = null;
      optionsRef.current = null;
      activeRef.current = false;
      resolve?.(false);
    }
  }, [options]);

  useEffect(() => {
    return () => {
      const resolve = resolverRef.current;
      resolverRef.current = null;
      optionsRef.current = null;
      activeRef.current = false;
      isLoadingRef.current = false;
      resolve?.(false);
    };
  }, []);

  const confirm = useCallback<ConfirmFn>((nextOptions) => {
    if (activeRef.current) {
      return Promise.resolve(false);
    }
    activeRef.current = true;
    optionsRef.current = nextOptions;
    setIsLoading(false);
    setOptions(nextOptions);
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
    });
  }, []);

  const handleCancel = useCallback(() => {
    if (isLoadingRef.current) return;
    const resolve = resolverRef.current;
    resolverRef.current = null;
    optionsRef.current = null;
    activeRef.current = false;
    setIsLoading(false);
    setOptions(null);
    resolve?.(false);
  }, []);

  const handleConfirm = useCallback(async () => {
    const current = optionsRef.current;
    if (!current || isLoadingRef.current) return;

    if (!current.onConfirm) {
      const resolve = resolverRef.current;
      resolverRef.current = null;
      optionsRef.current = null;
      activeRef.current = false;
      setOptions(null);
      resolve?.(true);
      return;
    }

    isLoadingRef.current = true;
    setIsLoading(true);
    try {
      await current.onConfirm();
      const resolve = resolverRef.current;
      resolverRef.current = null;
      optionsRef.current = null;
      activeRef.current = false;
      isLoadingRef.current = false;
      setIsLoading(false);
      setOptions(null);
      resolve?.(true);
    } catch {
      isLoadingRef.current = false;
      setIsLoading(false);
      if (current.keepOpenOnError) {
        return;
      }
      const resolve = resolverRef.current;
      resolverRef.current = null;
      optionsRef.current = null;
      activeRef.current = false;
      setOptions(null);
      resolve?.(false);
    }
  }, []);

  const isOpen = options !== null;

  return (
    <ConfirmActionContext.Provider value={confirm}>
      <ConfirmStateContext.Provider value={isOpen}>
        {children}
        <ConfirmDialog
          isOpen={isOpen}
          title={options?.title ?? ''}
          message={options?.message ?? ''}
          confirmLabel={options?.confirmLabel}
          cancelLabel={options?.cancelLabel}
          danger={options?.danger}
          isLoading={isLoading}
          onConfirm={() => {
            void handleConfirm();
          }}
          onCancel={handleCancel}
        />
      </ConfirmStateContext.Provider>
    </ConfirmActionContext.Provider>
  );
}

/**
 * Mengembalikan fungsi konfirmasi imperatif berbasis Promise (`useConfirm()`).
 * Wajib dipanggil di dalam `<ConfirmProvider>`.
 */
export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmActionContext);
  if (!ctx) {
    throw new Error('useConfirm harus dipanggil di dalam <ConfirmProvider>.');
  }
  return ctx;
}

/**
 * Mengembalikan status apakah dialog konfirmasi global sedang terbuka.
 * Berguna untuk mengunci keyboard shortcut pada halaman bershortcut.
 */
export function useIsConfirmOpen(): boolean {
  const ctx = useContext(ConfirmStateContext);
  if (ctx === null) {
    throw new Error('useIsConfirmOpen harus dipanggil di dalam <ConfirmProvider>.');
  }
  return ctx;
}
