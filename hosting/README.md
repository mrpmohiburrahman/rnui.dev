# RNUI production

Cloudflare Pages serves the static website. Only `/products` and `/api/*` use a Pages Function. The function adds contributor metadata and forwards API requests to AlexHost. R2 serves the videos and posters. The archive uses a different deployment.

## Deployment

The Publish RNUI workflow runs on `main`. The Linux runner builds both packages from the same commit. The build uses only public browser settings. The server keeps the private settings in `~/rnui-api/production.env`.

1. Run `pnpm install --frozen-lockfile`.
2. Run `pnpm check-types`.
3. Run `pnpm test`.
4. Supply the public settings from `.env.example`.
5. Run `node hosting/build.mjs api` on Linux x64.
6. Run `node hosting/build.mjs pages`.
7. Publish only `dist/pages` to the `rnui-catalogue` project.
8. Run `node hosting/check.mjs`.
9. Run `node hosting/browser.mjs` on a computer with Chrome.

The browser test blocks writes. Neither test authenticates a real user or sends mail. Test those operations separately with consent.

## Server configuration

The VPS uses `hosting/compose.yaml` and `hosting/receive.sh` in `~/rnui-api`. The server needs the Docker `proxy` network and the Traefik `myresolver` certificate resolver. The restricted SSH command accepts a compressed `dist/api` archive. It retains the previous release and restores it if the health check fails.

GitHub uses `RNUI_DEPLOY_KEY`, `RNUI_HOST_KEY`, `RNUI_PUBLIC_BUILD`, and `RNUI_PAGES_TOKEN`. The Pages production environment and the API share `RNUI_ORIGIN_SECRET`. Never put this value in public settings. A change to the receiver or Compose file requires a separate transfer to the VPS.

## Recovery

Use the previous successful commit to restore both services. For an API failure, change the `current` link to the previous release in `~/rnui-api/releases`. Run `docker compose up -d --force-recreate api` from `~/rnui-api`. Select the corresponding deployment in Cloudflare Pages. Repeat both tests.

## Limits

The free plan limits function requests. The API container has a 384 MiB memory limit. R2 can charge for storage and requests above the free allowance. Monitor R2, Firestore, Resend, and PostHog separately.
