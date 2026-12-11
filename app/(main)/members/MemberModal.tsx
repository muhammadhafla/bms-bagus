'use client';

import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { toast } from 'sonner';
import { TextInput, SelectInput, Modal, ConfirmDialog, Button } from '@/components/ui';

interface Tier {
  id: string;
  name: string;
}

interface Member {
  id?: string;
  whatsapp_number: string;
  name: string;
  points: number;
  tier_id: string;
  prefer_digital_receipt: boolean;
}

interface MemberModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  initialData?: Member; // If undefined, it's CREATE mode
}

export default function MemberModal({ isOpen, onClose, onSuccess, initialData }: MemberModalProps) {
  const [loading, setLoading] = useState(false);
  const [tiers, setTiers] = useState<Tier[]>([]);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  const [formData, setFormData] = useState<Omit<Member, 'points'> & { points: number | string }>(
    () =>
      initialData
        ? { ...initialData }
        : {
            whatsapp_number: '',
            name: '',
            points: 0,
            tier_id: '',
            prefer_digital_receipt: false,
          },
  );
  const openSyncKey = isOpen ? (initialData?.id ?? 'create') : null;
  const [prevOpenSyncKey, setPrevOpenSyncKey] = useState<string | null>(openSyncKey);
  if (openSyncKey !== prevOpenSyncKey) {
    setPrevOpenSyncKey(openSyncKey);
    if (openSyncKey !== null) {
      setFormData(
        initialData
          ? { ...initialData }
          : {
              whatsapp_number: '',
              name: '',
              points: 0,
              tier_id: '',
              prefer_digital_receipt: false,
            },
      );
    }
  }

  const isEditMode = !!initialData?.id;

  const fetchTiers = useCallback(async () => {
    const { data, error } = await supabase
      .from('member_tiers')
      .select('id, name')
      .order('min_points_required', { ascending: true });

    if (!error && data) {
      setTiers(data);
      // Auto-select first tier if creating new
      if (!initialData && data.length > 0) {
        setFormData((prev) => {
          if (!prev.tier_id) {
            return { ...prev, tier_id: data[0].id };
          }
          return prev;
        });
      }
    }
  }, [initialData]);

  useEffect(() => {
    if (isOpen) {
      fetchTiers();
    }
  }, [isOpen, fetchTiers]);

  if (!isOpen) return null;

  const handleDeleteClick = () => {
    setIsDeleteDialogOpen(true);
  };

  const executeDelete = async () => {
    if (!initialData?.id) return;
    setIsDeleteDialogOpen(false);
    
    setLoading(true);
    try {
      const { error } = await supabase.from('members').delete().eq('id', initialData.id);
      if (error) throw error;
      toast.success(`Member ${initialData.name} berhasil dihapus`);
      onSuccess();
    } catch (err: any) {
      console.error(err);
      toast.error(`Gagal menghapus: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (isEditMode && initialData?.id) {
        const { error } = await supabase
          .from('members')
          .update({
            whatsapp_number: formData.whatsapp_number,
            name: formData.name,
            points: Number(formData.points) || 0,
            tier_id: formData.tier_id,
            prefer_digital_receipt: formData.prefer_digital_receipt,
            updated_at: new Date().toISOString(),
          })
          .eq('id', initialData.id);
        if (error) throw error;
        toast.success(`Member ${formData.name} berhasil diperbarui`);
      } else {
        const { error } = await supabase.from('members').insert({
          whatsapp_number: formData.whatsapp_number,
          name: formData.name,
          points: Number(formData.points) || 0, // Biasanya 0 saat daftar, tapi admin bisa set
          tier_id: formData.tier_id,
          prefer_digital_receipt: formData.prefer_digital_receipt,
        });
        if (error) throw error;
        toast.success(`Member ${formData.name} berhasil didaftarkan`);
      }
      onSuccess();
    } catch (err: any) {
      console.error(err);
      toast.error(`Gagal menyimpan: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={isEditMode ? 'Edit Member' : 'Daftar Member Baru'}
        size="lg"
        isBottomSheetOnMobile={true}
      >
      <p className="-mt-2 mb-6 text-sm text-neutral-500">Lengkapi data pelanggan di bawah ini.</p>

      <form onSubmit={handleSubmit} className="space-y-4">
        <TextInput
          label="Nama Lengkap"
          type="text"
          required
          value={formData.name}
          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          placeholder="Contoh: Budi Santoso"
        />

        <TextInput
          label="Nomor WhatsApp"
          type="text"
          required
          value={formData.whatsapp_number}
          onChange={(e) => setFormData({ ...formData, whatsapp_number: e.target.value })}
          placeholder="Contoh: 081234567890"
        />

        <div className="grid grid-cols-2 gap-4">
          <SelectInput
            label="Tingkat (Tier)"
            required
            value={formData.tier_id}
            onChange={(value) => setFormData({ ...formData, tier_id: value })}
            options={tiers.map((t) => ({ value: t.id, label: t.name }))}
            placeholder="Pilih Tier..."
          />

          <TextInput
            label="Saldo Poin"
            type="number"
            min="0"
            required
            value={formData.points ?? ''}
            placeholder="0"
            onFocus={(e) => e.target.select()}
            onChange={(e) => {
              const val = e.target.value;
              setFormData({
                ...formData,
                points: val === '' ? '' : parseFloat(val) || 0,
              });
            }}
            onBlur={() => {
              if (formData.points === '' || formData.points === null) {
                setFormData((prev) => ({ ...prev, points: 0 }));
              }
            }}
          />
        </div>

        <label className="mt-2 flex cursor-pointer items-center gap-3 rounded-xl border border-neutral-200 p-3 transition-colors hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-800/50">
          <input
            type="checkbox"
            checked={formData.prefer_digital_receipt}
            onChange={(e) => setFormData({ ...formData, prefer_digital_receipt: e.target.checked })}
            className="text-brand-500 focus:ring-brand-500 h-5 w-5 rounded"
          />
          <span className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
            Kirim Struk Digital via WhatsApp
          </span>
        </label>

        {isEditMode ? (
          <div className="flex flex-col gap-2 pt-4 border-t border-neutral-200 dark:border-neutral-800 sm:flex-row sm:items-center sm:justify-between">
            <div className="grid grid-cols-2 gap-2 sm:contents">
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={handleDeleteClick}
                disabled={loading}
                className="whitespace-nowrap sm:order-1"
              >
                Hapus
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={loading}
                className="whitespace-nowrap sm:order-3"
              >
                Simpan Perubahan
              </Button>
            </div>
            <Button
              type="button"
              variant="subtle"
              size="sm"
              onClick={onClose}
              className="w-full whitespace-nowrap sm:w-auto sm:order-2 sm:ml-auto"
            >
              Batal
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-3 pt-4 border-t border-neutral-200 dark:border-neutral-800">
            <Button
              type="button"
              variant="subtle"
              size="sm"
              onClick={onClose}
              className="shrink-0 px-4 whitespace-nowrap"
            >
              Batal
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              loading={loading}
              className="flex-1 whitespace-nowrap"
            >
              Daftarkan Member
            </Button>
          </div>
        )}
      </form>
      </Modal>

      <ConfirmDialog
        isOpen={isDeleteDialogOpen}
        title="Hapus Member"
        message={`Apakah Anda yakin ingin menghapus member ${initialData?.name}? Data yang dihapus tidak dapat dikembalikan.`}
        confirmLabel="Hapus"
        cancelLabel="Batal"
        onConfirm={executeDelete}
        onCancel={() => setIsDeleteDialogOpen(false)}
        danger={true}
      />
    </>
  );
}
