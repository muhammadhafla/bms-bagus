import { NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyRoles, createAdminClient } from '@/lib/api/auth-guard';
import { fetchActivePromosMap } from '@/lib/api/promo-query';
import {
  chunkArray,
  dedupeIds,
  formatLabelPayloadItem,
  MAX_PRINT_QTY_PER_ITEM,
  MAX_TOTAL_LABELS_PER_JOB,
  PROMO_FETCH_ERROR_MSG,
  PROMO_QUERY_CHUNK_SIZE,
  type LabelPayloadItem,
} from '@/lib/utils/label-pricing';
import type { Json } from '@/types/supabase';

const jsonFieldSchema = z.custom<Json>(() => true);

const printItemInputSchema = z.object({
  inventory_id: z.uuid({ message: 'inventory_id tidak valid' }),
  qty: z
    .number()
    .int('Qty harus bilangan bulat')
    .min(1, 'Qty minimal 1')
    .max(MAX_PRINT_QTY_PER_ITEM, `Qty maksimal ${MAX_PRINT_QTY_PER_ITEM} per barang`),
});

const createPrintJobSchema = z
  .object({
    template_id: z.uuid({ message: 'template_id tidak valid' }),
    items: z
      .array(printItemInputSchema)
      .min(1, 'Daftar barang cetak kosong')
      .max(500, 'Maksimal 500 baris barang per antrean cetak')
      .optional(),
    payload_json: z
      .union([z.record(z.string(), jsonFieldSchema), z.array(jsonFieldSchema), z.string().min(1)])
      .optional(),
    gudang_id: z
      .union([z.uuid(), z.literal(''), z.null()])
      .optional()
      .transform((val) => (val ? val : null)),
  })
  .refine((data) => Boolean(data.items) !== Boolean(data.payload_json), {
    message: 'Kirim salah satu antara items atau payload_json',
  });

interface ServerInventoryLabelRow {
  id: string;
  nama_barang: string;
  kode_barcode: string | null;
  harga_jual: number;
  diskon: number | null;
  is_discontinued: boolean | null;
}

export async function POST(request: Request) {
  try {
    const { profile, error: authError } = await verifyRoles(request, [
      'admin',
      'kepala_cabang',
      'kepala_gudang',
      'staff_gudang',
      'kasir',
    ]);
    if (authError || !profile) return authError!;

    const rawBody = await request.json().catch(() => null);
    const parsed = createPrintJobSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Payload cetak tidak valid' },
        { status: 400 },
      );
    }

    const { template_id, items, payload_json, gudang_id: requestedGudangId } = parsed.data;
    const isAdmin = profile.roles.includes('admin');
    const supabase = createAdminClient();

    let effectiveGudangId: string | null = null;

    if (!isAdmin) {
      if (!profile.default_gudang_id) {
        return NextResponse.json(
          { error: 'Forbidden. Akun Anda belum memiliki cabang default.' },
          { status: 403 },
        );
      }
      if (requestedGudangId && requestedGudangId !== profile.default_gudang_id) {
        return NextResponse.json(
          { error: 'Forbidden. Tidak diizinkan mencetak ke cabang lain.' },
          { status: 403 },
        );
      }
      effectiveGudangId = profile.default_gudang_id;
    } else {
      effectiveGudangId = requestedGudangId || profile.default_gudang_id;
      if (!effectiveGudangId) {
        const { data: defaultGudang } = await supabase
          .from('gudang')
          .select('id')
          .eq('is_default', true)
          .maybeSingle();

        if (defaultGudang?.id) {
          effectiveGudangId = defaultGudang.id;
        } else {
          const { data: firstGudang } = await supabase
            .from('gudang')
            .select('id')
            .order('created_at', { ascending: true })
            .limit(1)
            .maybeSingle();

          effectiveGudangId = firstGudang?.id ?? null;
        }
      }
    }

    if (!effectiveGudangId) {
      return NextResponse.json(
        { error: 'gudang_id wajib ditentukan dan tidak ada gudang aktif' },
        { status: 400 },
      );
    }

    let finalPayload: NonNullable<Json>;

    if (items) {
      const totalLabels = items.reduce((sum, entry) => sum + entry.qty, 0);
      if (totalLabels > MAX_TOTAL_LABELS_PER_JOB) {
        return NextResponse.json(
          { error: `Total label maksimal ${MAX_TOTAL_LABELS_PER_JOB} per antrean cetak` },
          { status: 400 },
        );
      }

      const uniqueIds = dedupeIds(items.map((entry) => entry.inventory_id));
      const idChunks = chunkArray(uniqueIds, PROMO_QUERY_CHUNK_SIZE);
      const nowIso = new Date().toISOString();

      let inventoryRows: ServerInventoryLabelRow[];
      let activePromosMap: Record<string, number>;

      try {
        const [chunkedInventories, promosMap] = await Promise.all([
          Promise.all(
            idChunks.map(async (chunk) => {
              const { data: invData, error: invError } = await supabase
                .from('inventory')
                .select('id, nama_barang, kode_barcode, harga_jual, diskon, is_discontinued')
                .in('id', chunk);

              if (invError) {
                console.error('Fetch inventory for print job error:', invError);
                throw invError;
              }

              return (invData ?? []) as ServerInventoryLabelRow[];
            }),
          ),
          fetchActivePromosMap(supabase, {
            inventoryIds: uniqueIds,
            includeMemberOnly: false,
            nowIso,
          }),
        ]);

        inventoryRows = chunkedInventories.flat();
        activePromosMap = promosMap;
      } catch {
        return NextResponse.json({ error: PROMO_FETCH_ERROR_MSG }, { status: 503 });
      }

      const inventoryMap = new Map<string, ServerInventoryLabelRow>();
      for (const row of inventoryRows) {
        inventoryMap.set(row.id, row);
      }

      const resolvedItems: LabelPayloadItem[] = [];
      for (const entry of items) {
        const inv = inventoryMap.get(entry.inventory_id);
        if (!inv) {
          return NextResponse.json(
            { error: 'Ada barang yang tidak ditemukan di inventory' },
            { status: 404 },
          );
        }
        if (inv.is_discontinued) {
          return NextResponse.json(
            {
              error: `Barang "${inv.nama_barang}" sudah tidak aktif (discontinue) sehingga tidak dapat dicetak.`,
            },
            { status: 400 },
          );
        }

        const labelData = formatLabelPayloadItem(inv, activePromosMap);
        for (let i = 0; i < entry.qty; i += 1) {
          resolvedItems.push(labelData);
        }
      }

      finalPayload = resolvedItems as unknown as NonNullable<Json>;
    } else {
      finalPayload = payload_json!;
    }

    const { data, error } = await supabase
      .from('print_jobs')
      .insert({
        template_id,
        gudang_id: effectiveGudangId,
        payload_json: finalPayload,
        status: 'Pending',
      })
      .select()
      .single();

    if (error) {
      console.error('Create print job error:', error);
      return NextResponse.json({ error: 'Gagal membuat antrean cetak' }, { status: 400 });
    }

    return NextResponse.json({ job: data });
  } catch {
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
