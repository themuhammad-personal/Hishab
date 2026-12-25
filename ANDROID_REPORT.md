# Android Implementation Report

## Current Handoff

- Source: `main` commit `97e9d3d2dba4ff65793a09379d88b0f744108454`.
- Working branch: `android-native`, created from that source; never merge/push `main`.
- Stage 0: canonical domain, interchange, pages/sheets/shell and model pipeline inventoried in `PARITY.md`.
- Baseline: 169 web tests, 162 pass, 7 fail, all from `v3-enhancements.test.ts`.
- Native build, tests, APK, screenshot parity and ONNX runtime execution: not yet verified.

## Next Work

1. Pure JVM Kotlin core with exact integer money, schema-1 JSON/CSV, accounting and test fixtures exported from unchanged web code.
2. Compose pages and forms backed by atomic private storage; never discard draft until write succeeds.
3. Original path-based art/fonts/textures, native layered Canvas sky and intentional reduced-motion-aware animations.
4. Both intent models, deterministic monetary slots, safety fixes, 200+ labelled utterances and measured results.
5. CI debug APK/emulator checks, optional Secrets-based persistent release signing, and evidence-based visual comparisons.

## Policy

No tokens, signing keys, passwords or local SDK paths in Git. No INTERNET permission. Build tools may use the internet; the installed application must not. Web files are retained as the reference, not used as an embedded runtime.