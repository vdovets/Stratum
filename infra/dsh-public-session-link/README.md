# @stratum/public-session-link

DSH Web plugin: **Публичная ссылка** button in the session header that creates,
lists, copies and revokes a public read-only snapshot link of the current session
for external readers such as Perplexity.

- Host routes (under the owner's DSH browser session):
  `POST /api/stratum-public-link/create`, `GET /api/stratum-public-link/list?sessionId=…`,
  `POST /api/stratum-public-link/revoke`.
- Generation is delegated to `scripts/liveshare-public-snapshot.mjs`; the relay serves
  the snapshot anonymously at `https://liveshare.offlinenet.io/__liveshare/public/<token>`.
- Install in the `web` profile: copy this directory into the workspace and install it
  via Plugin Manager (**Plugins → Add plugin** → local directory) or `plugin_manager`
  `install_bundle` with the absolute directory path. Refresh the DSH page afterwards.
- Tests: `npm test` / `node --test test/*.test.mjs`.
- Details and limits: `docs/DETAIL.md`.
