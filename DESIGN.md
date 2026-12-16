# DESIGN.md: SessionReplay Analytics Workbench

## Direction
- **Identity**: Clean Cool-Neutral Product Analytics Workbench informed by the user's Session Replay reference screenshots (pure white surfaces over cool slate-gray workspace `#F3F5F8`, cobalt blue primary action `#155EEF`, multi-track colored timeline lanes, and dense scannable inspector panels).
- **Wordmark**: `SessionReplay` in crisp bold `Plus Jakarta Sans` paired with a minimal geometric play-frame brand mark.
- **Theme**: Crisp light workbench default with working Light/Dark toggle via `<meta name="color-scheme">` and `[data-theme]`.
- **Dial**: ENERGY 2 / RHYTHM 2 / MOTION 1

## Color Tokens (WCAG AA Verified via contrast-check.py)

### Light Mode (Default)
- Canvas (`--bg-canvas`): `#F3F5F8`
- Surface (`--bg-surface`): `#FFFFFF`
- Subtle Surface (`--bg-subtle`): `#F8FAFC`
- Ink Primary (`--ink-primary`): `#0F172A` (17.85:1 on surface, 16.35:1 on canvas)
- Ink Muted (`--ink-muted`): `#475569` (7.58:1 on surface, 6.94:1 on canvas)
- Subtle Label (`--ink-subtle`): `#64748B` (4.76:1 on surface)
- Structural Border (`--border-subtle`): `#E2E8F0`
- Control Border (`--border-control`): `#CBD5E1` (hover `#94A3B8`)
- Primary Accent (`--accent`): `#155EEF` (5.41:1 on white, white on accent = 5.41:1), soft `#EFF4FF`
- Danger / Errors (`--status-err`): `#C81E1E` (5.74:1 on white), soft `#FEF2F2`
- Warning / Friction (`--status-warn`): `#B45309` (5.02:1 on white), soft `#FFFBEB`
- Healthy / OK (`--status-ok`): `#0F766E` (5.47:1 on white), soft `#F0FDFA`
- Timeline Track Accents: Pages `#1E293B`, Actions `#2563EB`, Cursor `#E5A952`, Friction `#EA580C`, Errors `#DC2626`.

### Dark Mode
- Canvas (`--bg-canvas`): `#0F141D`
- Surface (`--bg-surface`): `#161D29`
- Subtle Surface (`--bg-subtle`): `#1E2736`
- Ink Primary (`--ink-primary`): `#F1F5F9` (15.44:1 on surface)
- Ink Muted (`--ink-muted`): `#94A3B8` (6.59:1 on surface)
- Structural Border (`--border-subtle`): `#263143`
- Control Border (`--border-control`): `#475569`
- Primary Accent (`--accent`): `#60A5FA` (6.65:1 on surface; `#0F141D` text on accent = 7.26:1), soft `#17253B`
- Danger / Errors (`--status-err`): `#F87171` (6.11:1 on surface), soft `#331B20`
- Warning / Friction (`--status-warn`): `#FBBF24` (10.13:1 on surface), soft `#332914`
- Healthy / OK (`--status-ok`): `#34D399` (8.80:1 on surface), soft `#122D28`

## Typography
- **UI & Headings**: `Plus Jakarta Sans`, -apple-system, BlinkMacSystemFont, sans-serif. Chosen for tight geometric clarity in dense operational panels, tabs, and filter pills.
- **Telemetry Data**: `IBM Plex Mono`, ui-monospace, monospace. Used for timestamps, URLs, selectors, HTTP payloads, and API keys.

## Design Decisions Log (R-31)
- **Color**: Cool neutral `#F3F5F8` canvas keeps the recorded website inside the replay stage visually dominant while cobalt blue anchors the active playhead, selected filters, and primary CTA.
- **Layout**: Session Player uses a full-bleed split workbench (viewport + custom transport + 5-lane timeline on the left; tabbed Summary/Events/DevTools/Visitor sidebar on the right) matching the user's reference screenshots.
- **Radius**: 6px cards/buttons, 8px viewport frame, pill filter chips strictly for event-stream category toggles.
- **Shadow & Glow**: Flat 1px borders for panels; light elevation shadow only on the replay iframe stage and `<dialog>` overlays. Zero glow or glassmorphism.
- **Motion**: MOTION 1 (crisp hover/focus/active transitions only, zero decorative loops).
