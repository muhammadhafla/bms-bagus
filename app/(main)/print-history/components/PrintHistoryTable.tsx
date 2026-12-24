import { PrintJob } from '../types';
import { renderStatusBadge, renderItemInfo, isCancellablePrintStatus } from './PrintHistoryHelpers';
import { formatDateTimeWIB } from '@/lib/utils';
import {
  Button,
  RowChevronHint,
  INTERACTIVE_ROW_CLASSES,
  STATIC_ROW_HOVER_CLASSES,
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

export function PrintHistoryTable({
  jobs,
  loading,
  onOpenDetail,
  onPromptRetry,
  onPromptCancel,
  onNavigatePrint,
}: Props) {
  return (
    <div className="hidden flex-1 overflow-x-auto md:block">
      <table className="w-full min-w-[800px] border-separate border-spacing-0 text-left">
        <thead className="border-b border-neutral-200/50 bg-white/50 backdrop-blur-md dark:border-neutral-800/50 dark:bg-neutral-950/50">
          <tr>
            <th className="p-4 font-semibold text-neutral-600 dark:text-neutral-300">ID Job</th>
            <th className="p-4 font-semibold text-neutral-600 dark:text-neutral-300">Gudang</th>
            <th className="p-4 font-semibold text-neutral-600 dark:text-neutral-300">Item</th>
            <th className="p-4 font-semibold text-neutral-600 dark:text-neutral-300">Status</th>
            <th className="p-4 font-semibold text-neutral-600 dark:text-neutral-300">Waktu Buat</th>
            <th className="p-4 font-semibold text-neutral-600 dark:text-neutral-300">Waktu Selesai</th>
            <th className="w-36 min-w-[140px] p-4 font-semibold text-neutral-600 dark:text-neutral-300">Aksi</th>
          </tr>
        </thead>
        <tbody>
          {loading ? (
            [...Array(5)].map((_, i) => (
              <tr key={i} className="border-b border-neutral-100 dark:border-neutral-800/50">
                <td className="p-4"><div className="h-4 w-20 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" /></td>
                <td className="p-4"><div className="h-4 w-28 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" /></td>
                <td className="p-4">
                  <div className="space-y-2">
                    <div className="h-4 w-40 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
                    <div className="h-3 w-24 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
                  </div>
                </td>
                <td className="p-4"><div className="h-6 w-20 animate-pulse rounded-full bg-neutral-200 dark:bg-neutral-800" /></td>
                <td className="p-4"><div className="h-4 w-32 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" /></td>
                <td className="p-4"><div className="h-4 w-32 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" /></td>
                <td className="p-4"><div className="h-8 w-24 animate-pulse rounded-lg bg-neutral-200 dark:bg-neutral-800" /></td>
              </tr>
            ))
          ) : jobs.length === 0 ? (
            <tr>
              <td colSpan={7} className="p-8 text-center">
                <div className="flex flex-col items-center justify-center px-4 py-16 text-neutral-500 dark:text-neutral-400">
                  <IconPrinter className="mb-4 h-16 w-16 text-neutral-300 dark:text-neutral-700" />
                  <h3 className="mb-2 text-lg font-semibold text-neutral-800 dark:text-neutral-200">
                    Belum Ada Riwayat
                  </h3>
                  <p className="mb-6 text-sm">
                    Anda belum pernah mencetak label apapun atau tidak ada data yang cocok dengan filter.
                  </p>
                  <Button onClick={onNavigatePrint} variant="primary" className="shadow-md">
                    Cetak Label Sekarang
                  </Button>
                </div>
              </td>
            </tr>
          ) : (
            jobs.map((job) => {
              const isExpandable = Array.isArray(job.payload_json);
              return (
              <tr
                key={job.id}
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
                className={`border-b border-neutral-100 text-sm dark:border-neutral-800/50 ${
                  isExpandable ? INTERACTIVE_ROW_CLASSES : STATIC_ROW_HOVER_CLASSES
                }`}
              >
                <td className="border-b border-neutral-100 p-4 dark:border-neutral-800/50">
                  <div className="flex items-center gap-1.5 font-mono text-xs text-neutral-500 dark:text-neutral-400">
                    {job.id.substring(0, 8)}...
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        navigator.clipboard.writeText(job.id);
                        toast.success('ID Job disalin');
                      }}
                      className="opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 hover:text-neutral-800 dark:hover:text-neutral-200"
                      title="Salin ID penuh"
                      aria-label="Salin ID penuh"
                    >
                      <IconCopy size={14} />
                    </button>
                  </div>
                </td>
                <td className="border-b border-neutral-100 p-4 dark:border-neutral-800/50">
                  {job.gudang ? (
                    <div className="flex flex-col">
                      <span className="font-medium text-neutral-900 dark:text-neutral-100">{job.gudang.nama}</span>
                      <span className="text-xs text-neutral-500 font-mono">({job.gudang.kode_gudang})</span>
                    </div>
                  ) : (
                    <span className="text-neutral-400 text-xs italic">-</span>
                  )}
                </td>
                <td className="border-b border-neutral-100 p-4 dark:border-neutral-800/50">{renderItemInfo(job, false)}</td>
                <td className="border-b border-neutral-100 p-4 dark:border-neutral-800/50">
                  <div className="flex flex-col items-start gap-1">
                    {renderStatusBadge(job.status)}
                    {job.device_name && (
                      <span className="text-[10px] text-neutral-400 font-mono">
                        🖥️ {job.device_name}
                      </span>
                    )}
                    {(job.status === 'Failed' || job.status === 'Cancelled') && job.error_message && (
                      <span
                        className={`text-[10px] line-clamp-1 ${
                          job.status === 'Failed'
                            ? 'text-red-500'
                            : 'text-neutral-500 dark:text-neutral-400'
                        }`}
                        title={job.error_message}
                      >
                        {job.error_message}
                      </span>
                    )}
                  </div>
                </td>
                <td className="border-b border-neutral-100 p-4 text-neutral-600 dark:border-neutral-800/50 dark:text-neutral-400">
                  {formatDateTimeWIB(job.created_at)}
                </td>
                <td className="border-b border-neutral-100 p-4 text-neutral-600 dark:border-neutral-800/50 dark:text-neutral-400">
                  {job.printed_at ? formatDateTimeWIB(job.printed_at) : '-'}
                </td>
                <td className="border-b border-neutral-100 p-4 dark:border-neutral-800/50">
                  <div className="flex items-center justify-end gap-2">
                    {isCancellablePrintStatus(job.status) ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        className="h-8 flex-1 justify-center rounded-lg border-rose-200 bg-rose-50 px-3 text-xs whitespace-nowrap text-rose-700 hover:bg-rose-100 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-900/50"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPromptCancel(job, e);
                        }}
                      >
                        <IconBan className="mr-1 h-3.5 w-3.5" /> Batal
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="secondary"
                        className="h-8 flex-1 justify-center rounded-lg px-3 text-xs whitespace-nowrap"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPromptRetry(job, e);
                        }}
                      >
                        <IconRefreshDot className="mr-1 h-3.5 w-3.5" /> Ulang
                      </Button>
                    )}
                    <div className="flex w-5 shrink-0 justify-end">
                      {isExpandable ? <RowChevronHint label="Detail" showLabel={false} /> : null}
                    </div>
                  </div>
                </td>
              </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
