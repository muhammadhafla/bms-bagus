# Supabase Migrations & Schema Dipindahkan ke `C:\project\bms-database`

Seluruh skema database Supabase (`letxagpmrumwcjuzruyg` / `dev_inventory`: `gfuthnloqufkvifcbqkk`), migrasi SQL, RLS policies, RPC functions, triggers, Storage policies, `pg_cron`, Edge Functions (`supabase/functions/*`), serta TypeScript types (`types/supabase.ts`) kini dikelola secara terpusat di:

- **Single Source of Truth**: `C:\project\bms-database`
- **Kontrak Lintas Repo**: Lihat `C:\project\bms-database\CONSUMERS.md` sebelum mengubah RPC, view, RLS, atau Realtime.
- **Arsip Migrasi Lama**: Salinan pasif folder `migrations/` lama dari repo ini tersimpan di `C:\project\bms-database\archive\legacy_migrations\inventory\`.

**DILARANG** membuat, mengedit, atau menjalankan migrasi SQL baru dari repositori `inventory` ini.
