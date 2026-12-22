# Deploying Pixel Atlas

The site is a static Vite build served as a static-assets-only Cloudflare Worker. The public atlas in R2 includes the base color atlas, semantic map, search index and style assets. A custom domain serves these files. The site finds it through `VITE_ATLAS_BASE`, which Vite inlines at build time.

The site is at `https://pixelatlas.org` (and `www`). The site and CLI default to the public atlas at `https://cdn.pixelatlas.org/atlas/v2`. The legacy color atlas remains available at `https://cdn.pixelatlas.org/atlas/v1`.

Everything below runs with Wrangler (a dev dependency) after `npx wrangler login`. The `pixelatlas.org` zone must be in the same Cloudflare account.

## 1. Atlas on R2

1. **Enable R2** once in the dashboard (R2 → enable; the free tier needs a payment method on file).
2. **Bucket:**

   ```bash
   npx wrangler r2 bucket create pixel-atlas
   ```

3. **Upload a future atlas version.** Build the atlas with `pipeline/build_atlas.py` and prepare the matching semantic assets. Confirm in R2 that the next version prefix is unused before passing it explicitly. For example, use `atlas/v3` if it is empty.

   ```bash
   R2_BUCKET=pixel-atlas ATLAS_PREFIX=atlas/v3 ./deploy/upload-atlas-wrangler.sh
   ```

   Both upload scripts require an explicit `ATLAS_PREFIX` of `atlas/v3` or later and reject the protected `atlas/v1` and `atlas/v2` prefixes. They set `Cache-Control: public, max-age=31536000, immutable`. Wrangler uploads in parallel (`JOBS`, default 8). The rclone script uses the S3 API and requires an R2 API token. Change `VITE_ATLAS_BASE` only after validating the full new atlas.
4. **CORS.** Bucket → Settings → CORS Policy → JSON tab, paste [`r2-cors.json`](r2-cors.json). Origins are `scheme://host[:port]` with no trailing slash; one `*` per origin is allowed (`https://*.example.com`), not in the port. Add any mirror's exact origin, such as the Hugging Face Space.
5. **Custom domain.** Bucket → Settings → Custom Domains → add `cdn.pixelatlas.org`.
6. **Check.**

   ```bash
   curl -sI -H 'Origin: https://pixelatlas.org' https://cdn.pixelatlas.org/atlas/v2/meta.json
   ```

   The response should carry `access-control-allow-origin` and the `cache-control` above. R2 only sends CORS headers when the request has an `Origin` header.

Notes:

- After a change to the CORS policy, purge the cache for `cdn.pixelatlas.org`, or cached objects keep their old headers.
- Cloudflare caches `.webp`, `.png` and `.bin` at the edge by default, but not `.json`. To cache the caption chunks too, add a Cache Rule for `cdn.pixelatlas.org` with "Eligible for cache".

### Semantic assets

Include the [base atlas, map, current search generation and style index](../hf/README.md) under the same published atlas prefix. Check the shared `layoutSha256` and confirm that the style metadata names the generation in `semantic/search/manifest.json`. Keep the prefix immutable. When changing a generation, upload the new directory under a fresh prefix before directing a site build to it with `VITE_ATLAS_BASE`. Include every preview sheet, the districts directory, and both the raw and gzip copies of map grids and style masks. The browser decompresses the `.gzip` files itself. Serve them as binary data with no `Content-Encoding` header. The legacy color atlas supports basic subject and color search.

The v2 prefix contains public atlas assets only. Keep the [optional Chinese caption overlay](../pipeline/captions/README.md) and model bundle separate. The upload scripts skip `cap-zh/`. Leave `VITE_CAP_ZH_BASE` empty for public builds. The bundled Space does not include these tiles.

### Optional V3 download

The main site uses vocabulary search by default. Users can load a local [V3 INT8 web bundle](../hf/model/ROUND3.md) from the model panel. To offer a user-initiated download on the main site, set `VITE_V3_DOWNLOAD_BASE` at build time to the pinned Hugging Face revision below. Keep `VITE_ENCODER_BASE` empty. Check CORS from the deployed site. The browser verifies all five files, runs a trial inference and saves the bundle in IndexedDB on the current origin. Users can delete it in the model panel. Leave both model variables empty for deployments without a hosted download. Follow the [static build instructions](../hf/README.md#static-space) for the Space.

```bash
VITE_V3_DOWNLOAD_BASE=https://huggingface.co/polang233/pixel-atlas-v3/resolve/5e733d2de9dab670c1c2751b1ce2802970b2d5e2/ npm run deploy
```

（主站默认使用词表。启用 V3 下载后，用户可在模型面板手动下载或加载本机模型。）

## 2. Site

```bash
npm run deploy
```

To serve precomputed results, run `node scripts/build-quick.mjs` with the same atlas generation as the CDN. Set `VITE_QUICK_BASE=/quick/<generation>` on the deployment command. Keep only that generation under `public/quick/`. Omit the variable to use the normal search path. See [build instructions](../hf/README.md).

This builds with `VITE_ATLAS_BASE=https://cdn.pixelatlas.org/atlas/v2` by default. Set the variable explicitly to use a different verified atlas. The command removes `dist/atlas` and runs `wrangler deploy --config deploy/wrangler.jsonc`, which attaches `pixelatlas.org` and `www.pixelatlas.org` as custom domains. Cache headers come from `public/_headers`. Verify the complete atlas on R2 before deploying the site.

Do not run bare `wrangler deploy` or `wrangler pages project create` in the repo root: recent Wrangler versions then auto-configure the project and rewrite `package.json` and the Vite config.

## Local check against another origin

```bash
VITE_ATLAS_BASE=https://cdn.pixelatlas.org/atlas/v2 npm run dev
```

The dev server's origin (for example `http://localhost:5179`) must be in the CORS policy.
