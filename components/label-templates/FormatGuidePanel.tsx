'use client';

import React from 'react';

export function FormatGuidePanel() {
  return (
    <div className="space-y-4 text-xs text-neutral-700 dark:text-neutral-300">
      <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
        <p className="mb-1.5 font-bold">Satuan Penting (Paritas Engine POS 203 DPI / 8 dot/mm)</p>
        <ul className="list-inside list-disc space-y-1">
          <li>
            <strong>Milimeter (mm):</strong> <code>x</code>, <code>y</code>, <code>width_mm</code>,{' '}
            <code>height_mm</code>, <code>gap_mm</code> (vertikal), <code>col_gap_mm</code>{' '}
            (horizontal), <code>maxWidth</code>, <code>barcode.height</code>, <code>logo.width/height</code>,{' '}
            <code>line.width</code>.
          </li>
          <li>
            <strong>Dots (1 mm = 8 dot):</strong> <code>line.thickness</code> (mis.{' '}
            <code>120</code> = 15 mm) dan <code>qrcode.size</code> (lebar per modul QR).
          </li>
          <li>
            <strong>Roll 3 kolom 108 mm:</strong> jika <code>width_mm ≤ 50</code> &amp;{' '}
            <code>columns = 3</code> tanpa offset kustom, POS otomatis memakai offset tetap{' '}
            <code>[16, 293, 570]</code> dots (<code>2.0 / 36.625 / 71.25 mm</code>).
          </li>
        </ul>
      </div>

      <div className="overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800">
        <table className="w-full text-left text-[11px]">
          <thead className="bg-neutral-100 text-neutral-600 dark:bg-neutral-800/70 dark:text-neutral-300">
            <tr>
              <th className="px-3 py-2 font-semibold">Tipe</th>
              <th className="px-3 py-2 font-semibold">Properti Aktif di POS</th>
              <th className="px-3 py-2 font-semibold">Catatan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
            <tr>
              <td className="px-3 py-2 font-mono font-semibold">text</td>
              <td className="px-3 py-2 font-mono">field, x, y, fontSize, align, maxLength, maxWidth</td>
              <td className="px-3 py-2">
                <code>align: &quot;center&quot;</code> menjadikan <code>x</code> titik tengah.
              </td>
            </tr>
            <tr>
              <td className="px-3 py-2 font-mono font-semibold">price</td>
              <td className="px-3 py-2 font-mono">field, x, y, fontSize, prefix, maxWidth</td>
              <td className="px-3 py-2">
                Selalu center di <code>x</code>; default prefix <code>&quot;Rp &quot;</code>.
              </td>
            </tr>
            <tr>
              <td className="px-3 py-2 font-mono font-semibold">qrcode</td>
              <td className="px-3 py-2 font-mono">field, x, y, size, ecc</td>
              <td className="px-3 py-2">
                <code>(x, y)</code> kiri-atas; <code>ecc: &quot;M&quot;</code> paling aman di 15 mm.
              </td>
            </tr>
            <tr>
              <td className="px-3 py-2 font-mono font-semibold">barcode</td>
              <td className="px-3 py-2 font-mono">field, x, y, height</td>
              <td className="px-3 py-2">Code128 tanpa teks bawah (narrow/wide tetap 2/2).</td>
            </tr>
            <tr>
              <td className="px-3 py-2 font-mono font-semibold">line</td>
              <td className="px-3 py-2 font-mono">x, y, width, thickness</td>
              <td className="px-3 py-2">
                <code>BAR</code> TSPL. Garis potong vertikal 15 mm = <code>thickness: 120</code>.
              </td>
            </tr>
            <tr>
              <td className="px-3 py-2 font-mono font-semibold">logo</td>
              <td className="px-3 py-2 font-mono">logoName, x, y, width, height</td>
              <td className="px-3 py-2">
                Fit/contain 1-bit monokrom (<code>brightness &lt; 160</code>).
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        <div className="rounded-xl border border-neutral-200 p-3 dark:border-neutral-800">
          <p className="mb-1 font-bold text-neutral-900 dark:text-white">Pemetaan Alias Field</p>
          <ul className="space-y-0.5 font-mono text-[11px]">
            <li>nama_barang ↔ name</li>
            <li>harga_jual ↔ price</li>
            <li>kode_barcode ↔ barcode</li>
            <li>&quot;\&quot;PROMO\&quot;&quot; → teks statis</li>
          </ul>
        </div>
        <div className="rounded-xl border border-neutral-200 p-3 dark:border-neutral-800">
          <p className="mb-1 font-bold text-neutral-900 dark:text-white">
            Properti yang Diabaikan POS
          </p>
          <ul className="space-y-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
            <li>
              <code>bold</code> pada <code>text</code> / <code>price</code>
            </li>
            <li>
              <code>width</code> &amp; <code>includeText</code> pada <code>barcode</code>
            </li>
            <li>
              <code>fontSize</code> di luar batas 1–4 akan dipetakan ke <code>&quot;1&quot;</code>–
              <code>&quot;4&quot;</code>
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
