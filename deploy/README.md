# Deploying Pixel Atlas

The site is a static Vite build served as a static-assets-only Cloudflare Worker. The streaming atlas (`public/atlas/`, about 340 MB and 3,000 files, not in git) lives in an R2 bucket behind a custom domain. The site finds it through `VITE_ATLAS_BASE`, which Vite inlines at build time.

Addresses: site `https://pixelatlas.org` (and `www`), atlas `https://cdn.pixelatlas.org/atlas/v1`.

Everything below runs with Wrangler (a dev dependency) after `npx wrangler login`. The `pixelatlas.org` zone must be in the same Cloudflare account.

## 1. Atlas on R2

1. **Enable R2** once in the dashboard (R2 → enable; the free tier needs a payment method on file).
2. **Bucket:**

   ```bash
   npx wrangler r2 bucket create pixel-atlas
   ```

3. **Upload.** Build the atlas with `pipeline/build_atlas.py`, then:

   ```bash
   R2_BUCKET=pixel-atlas ./deploy/upload-atlas-wrangler.sh
   ```

   It uploads in parallel (`JOBS`, default 8) with `Cache-Control: public, max-age=31536000, immutable`, so a rebuilt atlas must go to a new prefix (`ATLAS_PREFIX=atlas/v2`), followed by a change of `VITE_ATLAS_BASE`. If you prefer the S3 API, `upload-atlas.sh` does the same with rclone (needs an R2 API token).
4. **CORS.** Bucket → Settings → CORS Policy → JSON tab, paste [`r2-cors.json`](r2-cors.json). Origins are `scheme://host[:port]` with no trailing slash; one `*` per origin is allowed (`https://*.example.com`), not in the port. Add any mirror's exact origin, such as the Hugging Face Space.
5. **Custom domain.** Bucket → Settings → Custom Domains → add `cdn.pixelatlas.org`.
6. **Check.**

   ```bash
   curl -sI -H 'Origin: https://pixelatlas.org' https://cdn.pixelatlas.org/atlas/v1/meta.json
   ```

   The response should carry `access-control-allow-origin` and the `cache-control` above. R2 only sends CORS headers when the request has an `Origin` header.

Notes:

- After a change to the CORS policy, purge the cache for `cdn.pixelatlas.org`, or cached objects keep their old headers.
- Cloudflare caches `.webp`, `.png` and `.bin` at the edge by default, but not `.json`. To cache the caption chunks too, add a Cache Rule for `cdn.pixelatlas.org` with "Eligible for cache".

### Semantic assets

Include the [base atlas, map, current search generation and style index](../hf/README.md) under the same published atlas prefix. Check the shared `layoutSha256` and confirm that the style metadata names the generation in `semantic/search/manifest.json`. Keep the prefix immutable. When changing a generation, upload the new directory under a fresh prefix before directing a site build to it with `VITE_ATLAS_BASE`. Include every preview sheet, the districts directory, and both the raw and gzip copies of map grids and style masks. The browser decompresses the `.gzip` files itself. Serve them as binary data with no `Content-Encoding` header. The original color atlas alone supports only basic subject search.

The first release candidate serves vocabulary search by default. Users with a verified [V3 INT8 web bundle](../hf/model/ROUND3.md) can load it from the model panel. Hosting the bundle is optional and requires confirmed distribution terms. To enable it, stage the five matching files from one V3 export at a versioned model URL, verify the package checksums and set `VITE_V3_DOWNLOAD_BASE` to that directory when building. This exposes the explicit download button. The browser verifies the five hashes, performs a trial inference and saves the bundle in IndexedDB on the current origin. Users can delete this copy in the model panel. Keep the automatic preview setting `VITE_ENCODER_BASE` empty to avoid a second download path. For a separate origin, confirm CORS from the deployed site and, if applicable, the Space iframe. Leave both variables empty for a new deployment without a hosted model. On an existing origin, users who saved the model can still remove it from the model panel. Follow the [static build instructions](../hf/README.md#static-space) for the Space.

（首版候选默认使用词表，本机 V3 可手动加载。托管前需确认权重分发条款，校验五个文件，并检查跨域访问。）

Keep the [optional Chinese caption overlay](../pipeline/captions/README.md) separate from the release atlas. The upload scripts skip `cap-zh/`. Leave `VITE_CAP_ZH_BASE` empty for public builds. The bundled Space does not include these tiles.

## 2. Site

```bash
npm run deploy
```

This builds with `VITE_ATLAS_BASE=https://cdn.pixelatlas.org/atlas/v1` by default (set the verified new prefix in the environment for a semantic release), removes `dist/atlas`, and runs `wrangler deploy --config deploy/wrangler.jsonc`, which also attaches `pixelatlas.org` and `www.pixelatlas.org` as custom domains. Cache headers come from `public/_headers`. Finish part 1 first: without the atlas on R2 the deployed site cannot load the planet.

Do not run bare `wrangler deploy` or `wrangler pages project create` in the repo root: recent Wrangler versions then auto-configure the project and rewrite `package.json` and the Vite config.

## Local check against another origin

```bash
VITE_ATLAS_BASE=https://cdn.pixelatlas.org/atlas/v1 npm run dev
```

The dev server's origin (for example `http://localhost:5179`) must be in the CORS policy.
