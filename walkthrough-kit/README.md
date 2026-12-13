# walkthrough-kit

Two drop-in modules for the walkthrough app, plus a small demo to try them:

- `src/stages/`: build-stage toggle (structure → finishes → furniture). Wrap scene parts in
  `<StageLayer stage="finishes">…</StageLayer>` and put `<StageToggle />` in the HUD. Stages are cumulative.
- `src/share/`: per-project client link. `<ShareDialog>` on the contractor side, `<ClientGate>` on the client side.

Run: `npm install && npm run dev`. The demo opens in contractor mode; "שיתוף עם לקוח" makes a link that opens in client (read-only) mode.

## How the share link works (v1)

- The whole project (name, allowed stages, opening stage, expiry, model data) is compressed into the URL fragment: `#share=p.<data>` or `#share=e.<data>`.
- The fragment is never sent to a server, so no backend is needed and it works on GitHub Pages.
- With a password, the data is encrypted (PBKDF2-SHA256 250k + AES-GCM-256, WebCrypto). Without the password the link is unreadable.
  shotbox's Basic-auth middleware was not reused: it needs a server, and a static site would only hide the UI, not the data.

## Known limits (guesses to revisit)

- Link length grows with the model. Fine for wall/room data (the demo link is ~600 chars); a real GLB must be hosted and the link should carry its URL instead.
- Expiry is checked in the browser only, and a link can't be revoked. Both need a backend (e.g. Supabase): store projects there and put only a random id in the link.
- The "contractor" side has no login yet: anyone who opens the app without `#share=` gets the editor.
