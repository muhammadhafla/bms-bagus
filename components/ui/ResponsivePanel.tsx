'use client';

import { Drawer } from 'vaul';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useKeyboardInset } from '@/hooks/useKeyboardInset';
import { useBackButtonGuard } from '@/hooks/useBackButtonGuard';

interface ResponsivePanelProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  snapPoints?: (number | string)[];
  defaultSnap?: number | string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

export function ResponsivePanel({
  isOpen,
  onClose,
  title,
  children,
  snapPoints,
  defaultSnap,
  size = 'md',
}: ResponsivePanelProps) {
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const direction = isDesktop ? 'right' : 'bottom';
  const { keyboardInset, viewportHeight } = useKeyboardInset(!isDesktop && isOpen);

  useBackButtonGuard(isOpen, {
    onBack: () => {
      onClose();
      return 'close';
    },
  });

  return (
    <Drawer.Root
      open={isOpen}
      onOpenChange={(open) => !open && onClose()}
      direction={direction}
      snapPoints={!isDesktop ? snapPoints : undefined}
      repositionInputs={false}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-[100] bg-black/50" />

        <Drawer.Content
          style={
            !isDesktop && keyboardInset > 0 && viewportHeight > 0
              ? {
                  bottom: `${keyboardInset}px`,
                  maxHeight: `${Math.round(viewportHeight * 0.92)}px`,
                }
              : undefined
          }
          className={`fixed z-[101] flex flex-col bg-white focus:outline-none dark:bg-neutral-950 ${
            isDesktop
              ? `top-0 right-0 h-full w-full ${
                  size === 'sm' ? 'max-w-sm' :
                  size === 'lg' ? 'max-w-lg' :
                  size === 'xl' ? 'max-w-2xl' :
                  'max-w-md'
                } shadow-xl`
              : 'right-0 bottom-0 left-0 max-h-[92svh] rounded-t-2xl pb-[env(safe-area-inset-bottom)]'
          } `}
        >
          {/* Drag handle — hanya di mobile */}
          {!isDesktop && (
            <div className="flex shrink-0 justify-center pt-3 pb-1">
              <div className="h-1.5 w-12 rounded-full bg-neutral-300 dark:bg-neutral-700" />
            </div>
          )}

          {/* Header */}
          <div className="flex shrink-0 items-center justify-between border-b border-neutral-200 px-4 py-2.5 sm:px-5 sm:py-3.5 dark:border-neutral-800">
            <Drawer.Title className="text-base font-semibold text-neutral-900 sm:text-lg dark:text-white truncate">
              {title}
            </Drawer.Title>
          </div>

          {/* Konten scrollable */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5">{children}</div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
