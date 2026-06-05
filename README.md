# Shifter Socials — Facturatie dashboard

React + Vite app op Supabase, klaar voor Vercel. Zelfde stack als de CRM.

## 1. Lokaal opzetten
```bash
npm install
cp .env.example .env
# vul in .env je VITE_SUPABASE_ANON_KEY in (Supabase -> Project Settings -> API -> anon public)
npm run dev
```
De app draait dan op http://localhost:5173 en vraagt je om in te loggen via magic link.

## 2. Online zetten (Vercel)
1. Push deze map naar een GitHub-repo.
2. In Vercel: New Project -> importeer de repo (framework wordt automatisch als Vite herkend).
3. Bij Environment Variables zet je:
   - `VITE_SUPABASE_URL` = https://dmxckxzbkbwrpbhbbznd.supabase.co
   - `VITE_SUPABASE_ANON_KEY` = je anon key
4. Deploy.
5. In Supabase -> Authentication -> URL Configuration: voeg je Vercel-URL toe bij Site URL en Redirect URLs (anders werkt de magic-link-redirect niet).

## Data
- Leest live uit de views `facturen_overzicht` en de tabel `klanten`.
- Schrijft naar `verkoopfacturen` (betaald / reminder / verrekenen).
- Realtime: het scherm werkt bij zodra er data wijzigt (handig voor Diego en Ian samen).

De PDF-intake (facturen automatisch inlezen en wegschrijven) is een aparte stap die hier later bovenop komt.
