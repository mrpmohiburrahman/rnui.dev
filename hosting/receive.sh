#!/bin/sh
# This forced SSH command accepts one Linux standalone archive from main.
set -eu
cd "$HOME/rnui-api"
exec 9>deploy.lock
flock -n 9
mkdir -p releases
release=$(mktemp -d releases/api.XXXXXXXX)
chmod 755 "$release"
tar --no-same-owner -xzf - -C "$release"
test -f "$release/.next/split-api/server.js"
mkdir -p "$release/.next/split-api/.next/cache"
old=$(readlink current || true)
activate() {
  ln -sfn "$1" current
  docker compose up -d --force-recreate api
}
if activate "$release"; then
  for attempt in $(seq 1 15); do
    if docker compose exec -T api node -e '
      fetch("http://127.0.0.1:3000/api/counters-collection",{headers:{"x-rnui-origin":process.env.RNUI_ORIGIN_SECRET}})
        .then(async r=>{if(!r.ok||!(await r.json()).collection)process.exit(1)})
        .catch(()=>process.exit(1))'; then
      for dir in releases/api.*; do
        if [ "$dir" != "$release" ] && [ "$dir" != "$old" ]; then rm -rf -- "$dir"; fi
      done
      exit 0
    fi
    sleep 2
  done
fi
if [ -n "$old" ]; then activate "$old"; fi
exit 1
