# Sahra visual direction

This direction adapts the Unslop workflow by Damir Sokolovsky (CC BY 4.0):
https://github.com/heydamir/unslop

## Five-line lane

- **Character:** a welcoming late-night Arabic voice majlis; calm, grounded, warm, and social.
- **World:** dark stone, worn brass, sand-colored textiles, and quiet desert-night atmosphere.
- **Color:** ink charcoal for the canvas, warm sand for secondary surfaces, muted brass for the single accent; no competing neon palette.
- **Type:** keep the existing Arabic font stack (Tajawal / Baloo Bhaijaan 2 / Lalezar); use clear weight and restrained tracking rather than decorative gradient text.
- **Signature detail:** a small brass moon/lantern cue in the app chrome; reserve richer color for real room artwork, gifts, and live activity.

## Pass order

1. Spacing and touch targets.
2. Color and surface hierarchy.
3. Icons.
4. Copy.
5. Typography.
6. Layout.
7. Component details.
8. Product visuals.
9. Motion and accessibility.

## Invariants

- Preserve existing app features, routes, local data behavior, and Arabic RTL layout.
- Keep server migration and remote realtime out of this local-design pass.
- Do not replace real product content with decorative placeholder art.
- Keep motion quiet and honor `prefers-reduced-motion`.
- Work only on `design/unslop-sahra-local`; do not modify or merge `main` without explicit approval.
