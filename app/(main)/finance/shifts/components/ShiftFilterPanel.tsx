import { DateRangePicker, SelectInput, Button } from '@/components/ui';
import { ResponsivePanel } from '@/components/ui/ResponsivePanel';
import type { KasirOption } from '@/lib/api/shifts';

export interface ShiftFilterState {
  startDate: string;
  endDate: string;
  gudangId: string;
  kasirId: string;
  status: 'all' | 'CLOSED' | 'OPEN';
  closeReason: 'all' | 'MANUAL' | 'AUTO_EXPIRED' | 'ORPHAN_CLOSED';
  platform: 'all' | 'WINDOWS' | 'LINUX' | 'ANDROID';
  discrepancy: 'all' | 'balanced' | 'short' | 'over' | 'any_diff';
  sortBy: 'end_time' | 'start_time' | 'closing_cash' | 'cash_difference';
  sortDir: 'asc' | 'desc';
}

interface ShiftFilterPanelProps {
  isOpen: boolean;
  onClose: () => void;
  gudangList: { id: string; nama: string; kode_gudang: string }[];
  kasirList: KasirOption[];
  tempFilters: ShiftFilterState;
  setTempFilters: React.Dispatch<React.SetStateAction<ShiftFilterState>>;
  onApply: () => void;
  onReset: () => void;
}

export function ShiftFilterPanel({
  isOpen,
  onClose,
  gudangList,
  kasirList,
  tempFilters,
  setTempFilters,
  onApply,
  onReset,
}: ShiftFilterPanelProps) {
  return (
    <ResponsivePanel
      isOpen={isOpen}
      onClose={onClose}
      title="Filter Riwayat Tutup Kasir"
      footer={
        <div className="flex gap-3">
          <Button variant="secondary" className="w-1/2" onClick={onReset}>
            Reset
          </Button>
          <Button variant="primary" className="w-1/2" onClick={onApply}>
            Terapkan
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <DateRangePicker
          startDate={tempFilters.startDate}
          endDate={tempFilters.endDate}
          onChange={(start, end) => {
            setTempFilters((prev) => ({ ...prev, startDate: start, endDate: end }));
          }}
          label="Periode Tanggal"
          className="w-full"
        />

        <SelectInput
          label="Lokasi Toko / Outlet"
          value={tempFilters.gudangId}
          onChange={(val) => setTempFilters((prev) => ({ ...prev, gudangId: val }))}
          options={[
            { label: 'Semua Outlet', value: '' },
            ...gudangList.map((g) => ({
              label: `${g.nama} (${g.kode_gudang})`,
              value: g.id,
            })),
          ]}
        />

        <SelectInput
          label="Kasir"
          value={tempFilters.kasirId}
          onChange={(val) => setTempFilters((prev) => ({ ...prev, kasirId: val }))}
          options={[
            { label: 'Semua Kasir', value: '' },
            ...kasirList.map((k) => ({
              label: k.username ? `${k.nama} (@${k.username})` : k.nama,
              value: k.id,
            })),
          ]}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <SelectInput
            label="Status Shift"
            value={tempFilters.status}
            clearable={false}
            onChange={(val) =>
              setTempFilters((prev) => ({
                ...prev,
                status: val as ShiftFilterState['status'],
              }))
            }
            options={[
              { label: 'Semua Status', value: 'all' },
              { label: 'Ditutup', value: 'CLOSED' },
              { label: 'Masih Aktif', value: 'OPEN' },
            ]}
          />

          <SelectInput
            label="Alasan Tutup"
            value={tempFilters.closeReason}
            clearable={false}
            onChange={(val) =>
              setTempFilters((prev) => ({
                ...prev,
                closeReason: val as ShiftFilterState['closeReason'],
              }))
            }
            options={[
              { label: 'Semua Alasan', value: 'all' },
              { label: 'Manual', value: 'MANUAL' },
              { label: 'Otomatis (>24 jam)', value: 'AUTO_EXPIRED' },
              { label: 'Otomatis (Tertinggal)', value: 'ORPHAN_CLOSED' },
            ]}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <SelectInput
            label="Platform POS"
            value={tempFilters.platform}
            clearable={false}
            onChange={(val) =>
              setTempFilters((prev) => ({
                ...prev,
                platform: val as ShiftFilterState['platform'],
              }))
            }
            options={[
              { label: 'Semua Platform', value: 'all' },
              { label: 'WINDOWS', value: 'WINDOWS' },
              { label: 'LINUX', value: 'LINUX' },
              { label: 'ANDROID', value: 'ANDROID' },
            ]}
          />

          <SelectInput
            label="Selisih Kas (Manual)"
            value={tempFilters.discrepancy}
            clearable={false}
            onChange={(val) =>
              setTempFilters((prev) => ({
                ...prev,
                discrepancy: val as ShiftFilterState['discrepancy'],
              }))
            }
            options={[
              { label: 'Semua', value: 'all' },
              { label: 'Pas (Rp 0)', value: 'balanced' },
              { label: 'Kurang (< Rp 0)', value: 'short' },
              { label: 'Lebih (> Rp 0)', value: 'over' },
              { label: 'Ada Selisih (!= 0)', value: 'any_diff' },
            ]}
          />
        </div>

        <SelectInput
          label="Urutkan Berdasarkan"
          value={`${tempFilters.sortBy}:${tempFilters.sortDir}`}
          clearable={false}
          onChange={(val) => {
            const [sortBy, sortDir] = val.split(':');
            setTempFilters((prev) => ({
              ...prev,
              sortBy: sortBy as ShiftFilterState['sortBy'],
              sortDir: sortDir as 'asc' | 'desc',
            }));
          }}
          options={[
            { label: 'Waktu Tutup: Terbaru', value: 'end_time:desc' },
            { label: 'Waktu Tutup: Terlama', value: 'end_time:asc' },
            { label: 'Waktu Mulai: Terbaru', value: 'start_time:desc' },
            { label: 'Setoran Owner: Terbesar', value: 'closing_cash:desc' },
            { label: 'Setoran Owner: Terkecil', value: 'closing_cash:asc' },
            { label: 'Selisih: Terbesar (Kurang Dulu)', value: 'cash_difference:asc' },
            { label: 'Selisih: Terbesar (Lebih Dulu)', value: 'cash_difference:desc' },
          ]}
        />

        <div className="h-1" aria-hidden="true" />
      </div>
    </ResponsivePanel>
  );
}
