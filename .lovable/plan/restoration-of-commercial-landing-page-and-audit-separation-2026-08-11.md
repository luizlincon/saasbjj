# Restoration of Commercial Landing Page and Audit Separation

Separating internal audit content from the public-facing landing page and restoring a high-end commercial experience for Progressive Checkmat BJJ.

## User Review Required

> [!IMPORTANT]
> - The Landing Page at `/` will be completely replaced with commercial content.
> - Technical audit details will move to a protected route: `/_authenticated/admin/auditoria`.
> - The new design uses the approved Bege/Grafite/Dark palette.

## Technical Details

### 1. Route Reorganization
- **Move Audit Content**: Move current `src/routes/index.tsx` content to `src/routes/_authenticated/_admin.auditoria.tsx`.
- **Public Landing Page**: Rewrite `src/routes/index.tsx` as a commercial page.
- **Route Guards**: Ensure the audit page is protected by the `_admin` layout guard.

### 2. Commercial Landing Page Features
- **Hero**: Strong branding for "Progressive Checkmat BJJ" with a "Jiu-Jitsu to Evolve" message.
- **Plans Section**: Fetch and display "Guerreiro", "Competidor", and "Elite" plans from the database.
- **Schedule Section**: Since no classes are registered, show a "Contact us for the latest schedule" message.
- **Design**: 
    - Full-bleed layouts using fluid typography.
    - Semantic palette usage (#0D0D0F, #D7D3CA).
    - Touch targets > 44px for mobile ergonomics.
- **SEO**: Update route `head()` with specific commercial metadata.
- **Navigation**: Clean header with "Matricule-se" CTA and discrete admin access in the footer.

### 3. Data & Integrity
- **Plans**: Use `supabase` to fetch active plans.
- **Security**: No technical terms (RLS, biometrics, Asaas) will be visible on the public page.
