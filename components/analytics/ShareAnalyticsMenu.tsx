'use client';

import React, { useState, useRef, useEffect, useId } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  IconShare,
  IconCopy,
  IconBrandWhatsapp,
  IconPrinter,
  IconX,
  IconSend,
  IconWifi,
  IconWifiOff,
} from '@tabler/icons-react';
import { Button } from '@/components/ui';
import { toast } from 'sonner';
import type { DashboardSummary } from '@/lib/api/analytics';
import { waBridgeApi } from '@/lib/api/wa-bridge';
import type { AnalyticsThresholds } from '@/lib/analytics/thresholds';
import {
  formatAnalyticsWhatsappSummary,
  normalizeWhatsappPhone,
} from '@/lib/analytics/summaryFormatter';

interface ShareAnalyticsMenuProps {
  summary?: DashboardSummary;
  startDate: string;
  endDate: string;
  gudangId?: string;
  gudangLabel?: string;
  thresholds: AnalyticsThresholds;
  onEnsureSummaryLoaded?: () => void;
}

export function ShareAnalyticsMenu({
  summary,
  startDate,
  endDate,
  gudangId,
  gudangLabel,
  thresholds,
  onEnsureSummaryLoaded,
}: ShareAnalyticsMenuProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [waModalOpen, setWaModalOpen] = useState(false);
  const [phone, setPhone] = useState('');
  const [messageText, setMessageText] = useState('');
  const [sending, setSending] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const phoneInputId = useId();
  const msgTextareaId = useId();

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [menuOpen]);

  const { data: bridgeRes } = useQuery({
    queryKey: ['wa-bridge-status-analytics', gudangId || 'global'],
    queryFn: () => waBridgeApi.getBridgeStatus(gudangId || null),
    enabled: waModalOpen,
    staleTime: 30 * 1000,
  });
  const bridgeStatus = bridgeRes?.data;

  const generateText = () => {
    if (!summary) return '';
    return formatAnalyticsWhatsappSummary({
      summary,
      startDate,
      endDate,
      gudangLabel,
      thresholds,
    });
  };

  const handleCopySummary = async () => {
    onEnsureSummaryLoaded?.();
    const text = generateText();
    if (!text) {
      toast.info('Sedang menyiapkan ringkasan data, coba sesaat lagi.');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Ringkasan WhatsApp disalin ke clipboard');
      setMenuOpen(false);
    } catch {
      toast.error('Gagal menyalin ke clipboard');
    }
  };

  const handleOpenWaModal = () => {
    onEnsureSummaryLoaded?.();
    const text = generateText();
    setMessageText(text || 'Memuat ringkasan analitik...');
    setMenuOpen(false);
    setWaModalOpen(true);
  };

  useEffect(() => {
    if (waModalOpen && summary && messageText === 'Memuat ringkasan analitik...') {
      setMessageText(
        formatAnalyticsWhatsappSummary({
          summary,
          startDate,
          endDate,
          gudangLabel,
          thresholds,
        }),
      );
    }
  }, [waModalOpen, summary, messageText, startDate, endDate, gudangLabel, thresholds]);

  const handlePrint = () => {
    onEnsureSummaryLoaded?.();
    setMenuOpen(false);
    if (!summary) {
      toast.info('Menunggu data ringkasan siap cetak...');
      return;
    }
    setTimeout(() => {
      window.print();
    }, 100);
  };

  const handleSendWa = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeWhatsappPhone(phone);
    if (normalized.length < 9) {
      toast.error('Masukkan nomor WhatsApp tujuan yang valid (mis. 0812... atau 62812...)');
      return;
    }
    if (!messageText.trim()) {
      toast.error('Isi pesan ringkasan tidak boleh kosong');
      return;
    }

    setSending(true);
    try {
      const refId = `analytics_${startDate || 'all'}_${endDate || 'all'}_${Date.now()}`;
      const res = await waBridgeApi.sendAnalyticsSummary(
        normalized,
        messageText.trim(),
        gudangId || null,
        refId,
      );
      if (res.error) {
        throw res.error;
      }
      toast.success(`Ringkasan dimasukkan ke antrean WhatsApp (${normalized})`);
      setWaModalOpen(false);
    } catch (err: any) {
      toast.error(err?.message || 'Gagal mengirim ringkasan via WA Bridge');
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <div ref={menuRef} className="relative print:hidden">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => {
            onEnsureSummaryLoaded?.();
            setMenuOpen((prev) => !prev);
          }}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-label="Bagikan atau cetak ringkasan"
          className="h-9 gap-1.5 px-2.5"
        >
          <IconShare size={17} stroke={1.75} />
          <span className="hidden sm:inline">Bagikan</span>
        </Button>

        {menuOpen && (
          <div
            role="menu"
            className="absolute right-0 z-30 mt-2 w-56 rounded-2xl border border-neutral-200 bg-white p-1.5 shadow-xl dark:border-neutral-700 dark:bg-neutral-900"
          >
            <button
              type="button"
              role="menuitem"
              onClick={handleCopySummary}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              <IconCopy size={16} className="text-brand-600" />
              <span>Salin Teks Ringkasan WA</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={handleOpenWaModal}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              <IconBrandWhatsapp size={16} className="text-emerald-600" />
              <span>Kirim via WA Bridge</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={handlePrint}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              <IconPrinter size={16} className="text-neutral-600 dark:text-neutral-300" />
              <span>Cetak / PDF Executive Brief</span>
            </button>
          </div>
        )}
      </div>

      {/* WA Bridge Modal */}
      {waModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Kirim Ringkasan Analitik via WhatsApp"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs print:hidden"
        >
          <div className="w-full max-w-lg rounded-2xl border border-neutral-200 bg-white p-5 shadow-2xl dark:border-neutral-800 dark:bg-neutral-900">
            <div className="mb-4 flex items-center justify-between border-b border-neutral-100 pb-3 dark:border-neutral-800">
              <div className="flex items-center gap-2">
                <IconBrandWhatsapp size={20} className="text-emerald-600" />
                <h3 className="text-base font-bold text-neutral-900 dark:text-white">
                  Kirim Ringkasan ke WhatsApp
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setWaModalOpen(false)}
                aria-label="Tutup modal"
                className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800"
              >
                <IconX size={18} />
              </button>
            </div>

            {/* Bridge status indicator */}
            <div className="mb-3 flex items-center gap-2 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs dark:border-neutral-800 dark:bg-neutral-800/40">
              {bridgeStatus?.connected ? (
                <>
                  <IconWifi size={15} className="text-emerald-600" />
                  <span className="font-medium text-emerald-700 dark:text-emerald-300">
                    WA Bridge Terhubung ({bridgeStatus.phone || bridgeStatus.name || 'Aktif'})
                  </span>
                </>
              ) : (
                <>
                  <IconWifiOff size={15} className="text-amber-600" />
                  <span className="text-neutral-600 dark:text-neutral-300">
                    Status WA Bridge:{' '}
                    {bridgeStatus?.is_session_corrupted
                      ? 'Sesi terganggu'
                      : bridgeStatus
                        ? 'Tidak terhubung'
                        : 'Belum aktif'}{' '}
                    (pesan tetap masuk antrean outbox)
                  </span>
                </>
              )}
            </div>

            <form onSubmit={handleSendWa} className="space-y-3">
              <div>
                <label
                  htmlFor={phoneInputId}
                  className="mb-1 block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
                >
                  Nomor WhatsApp Tujuan (Owner / Manajemen)
                </label>
                <input
                  id={phoneInputId}
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Contoh: 081234567890 atau 62812..."
                  required
                  className="w-full rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-900 focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                />
              </div>

              <div>
                <label
                  htmlFor={msgTextareaId}
                  className="mb-1 block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
                >
                  Pratinjau Pesan (dapat diedit)
                </label>
                <textarea
                  id={msgTextareaId}
                  rows={10}
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  className="w-full rounded-lg border border-neutral-200 bg-neutral-50 p-3 font-mono text-xs text-neutral-900 focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setWaModalOpen(false)}
                >
                  Batal
                </Button>
                <Button type="submit" variant="primary" size="sm" disabled={sending}>
                  <IconSend size={15} />
                  <span>{sending ? 'Mengirim...' : 'Kirim ke Antrean WA'}</span>
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
