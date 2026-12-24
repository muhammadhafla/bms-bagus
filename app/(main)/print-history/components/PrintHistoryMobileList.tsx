import { PrintJob } from '../types';
import { renderStatusBadge, renderItemInfo, isCancellablePrintStatus } from './PrintHistoryHelpers';
import { formatDateTimeWIB } from '@/lib/utils';
import {
  Button,
  RowChevronHint,
  INTERACTIVE_CARD_CLASSES,
  getInteractiveRowKeyDown,
  shouldIgnoreRowActivation,
} from '@/components/ui';
import { IconPrinter, IconRefreshDot, IconCopy, IconBan } from '@tabler/icons-react';
import { toast } from 'sonner';

interface Props {
  jobs: PrintJob[];
  loading: boolean;
  onOpenDetail: (job: PrintJob) => void;
  onPromptRetry: (job: PrintJob, e: React.MouseEvent) => void;
  onPromptCancel: (job: PrintJob, e: React.MouseEvent) => void;
  onNavigatePrint: () => void;
}

export function PrintHistoryMobileList({
  jobs,
  loading,
  onOpenDetail,
  onPromptRetry,
  onPromptCancel,
  onNavigatePrint,
}: Props) {
  if (loading) {
    return (
      <div className="block flex-1 space-y-4 p-4 md:hidden">
        {[...Array(5)].map((_, i) => (
          <div
            key={i}
            className="animate-pulse space-y-3 rounded-2xl border border-neutral-100 bg-white/50 p-3 dark:border-neutral-800/50 dark:bg-neutral-800/50"
          >
            <div className="flex items-center justify-between">
              <div className="h-4 w-32 rounded bg-neutral-200 dark:bg-neutral-700" />
              <div className="h-6 w-20 rounded-full bg-neutral-200 dark:bg-neutral-700" />
            </div>
            <div className="h-4 w-40 rounded bg-neutral-200 dark:bg-neutral-700" />
            <div className="h-3 w-24 rounded bg-neutral-200 dark:bg-neutral-700" />
            <div className="mt-2 h-3 w-20 rounded bg-neutral-200 dark:bg-neutral-700" />
          </div>
        ))}
      </div>
    );
  }

  if (jobs.length === 0) {
    return (
      <div className="block flex-1 space-y-4 p-4 md:hidden">
        <div className="flex flex-col items-center justify-center px-4 py-12 text-center text-neutral-500 dark:text-neutral-400">
          <IconPrinter className="mb-4 h-16 w-16 text-neutral-300 dark:text-neutral-700" />
          <h3 className="mb-2 text-lg font-semibold text-neutral-800 dark:text-neutral-200">
            Belum Ada Riwayat
          </h3>
          <p className="mb-6 max-w-[250px] text-sm">
            Anda belum pernah mencetak label apapun atau tidak ada data yang cocok dengan
            filter.
          </p>
          <Button
            onClick={onNavigatePrint}
            variant="primary"
            className="w-full max-w-xs shadow-md"
          >
            Cetak Label Sekarang
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="block flex-1 space-y-4 p-4 md:hidden">
      {jobs.map((job) => {
        const isExpandable = Array.isArray(job.payload_json);
        return (
        <div
          key={job.id}
          role={isExpandable ? 'button' : undefined}
          tabIndex={isExpandable ? 0 : undefined}
          onClick={
            isExpandable
              ? (e) => {
                  if (shouldIgnoreRowActivation(e)) return;
                  onOpenDetail(job);
                }
              : undefined
          }
          onKeyDown={isExpandable ? getInteractiveRowKeyDown(() => onOpenDetail(job)) : undefined}
          className={`relative flex flex-col gap-3 overflow-hidden rounded-2xl border border-neutral-100 bg-white/50 p-3 shadow-sm backdrop-blur-md dark:border-neutral-800/50 dark:bg-neutral-950/50 ${
            isExpandable ? INTERACTIVE_CARD_CLASSES : ''
          }`}
        >
          <div className="flex items-start justify-between">
            <div className="flex flex-col">
              <span className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">
                {formatDateTimeWIB(job.created_at)}
              </span>
              {job.gudang && (
                <span className="mt-0.5 text-xs font-medium text-brand-600 dark:text-brand-400">
                  📍 {job.gudang.nama}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {renderStatusBadge(job.status)}
              {isExpandable && <RowChevronHint showLabel={false} size={18} />}
            </div>
          </div>

          {renderItemInfo(job, false)}

          <div className="mt-2 flex items-center justify-between border-t border-neutral-100 pt-3 dark:border-neutral-800/50">
            <div className="flex flex-col gap-0.5 font-mono text-[10px] text-neutral-400">
              <div className="flex items-center gap-1">
                ID: {job.id.substring(0, 8)}...
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    navigator.clipboard.writeText(job.id);
                    toast.success('ID Job disalin');
                  }}
                  className="hover:text-neutral-600 dark:hover:text-neutral-200"
                  title="Salin ID"
                >
                  <IconCopy size={12} />
                </button>
              </div>
              {job.device_name && (
                <div>Device: {job.device_name}</div>
              )}
              {job.printed_at && (
                <div>Selesai: {formatDateTimeWIB(job.printed_at).split(' ')[1]}</div>
              )}
              {(job.status === 'Failed' || job.status === 'Cancelled') && job.error_message && (
                <div
                  className={`font-sans text-[10px] max-w-[180px] truncate ${
                    job.status === 'Failed'
                      ? 'text-red-500'
                      : 'text-neutral-500 dark:text-neutral-400'
                  }`}
                  title={job.error_message}
                >
                  {job.error_message}
                </div>
              )}
            </div>
            {isCancellablePrintStatus(job.status) ? (
              <Button
                size="sm"
                variant="secondary"
                className="h-8 rounded-lg border-rose-200 bg-rose-50 px-3 text-xs whitespace-nowrap text-rose-700 hover:bg-rose-100 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-900/50"
                onClick={(e) => {
                  e.stopPropagation();
                  onPromptCancel(job, e);
                }}
              >
                <IconBan className="mr-1 h-3.5 w-3.5" /> Batalkan
              </Button>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                className="h-8 rounded-lg px-3 text-xs"
                onClick={(e) => {
                  e.stopPropagation();
                  onPromptRetry(job, e);
                }}
              >
                <IconRefreshDot className="mr-1 h-3.5 w-3.5" /> Cetak Ulang
              </Button>
            )}
          </div>
        </div>
        );
      })}
    </div>
  );
}
