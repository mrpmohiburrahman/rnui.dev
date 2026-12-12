import { execFileSync } from "node:child_process"
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"

const target = process.argv[2]
if (!["api", "pages"].includes(target)) throw Error("Specify api or pages.")
const api = target === "api"
const cwd = resolve(".next/split-" + target)
rmSync(cwd, { recursive: true, force: true })
mkdirSync(cwd, { recursive: true })
const copy = (file, dest = file) =>
  cpSync(file, resolve(cwd, dest), {
    recursive: true,
    filter: (p) => !p.startsWith("data/prompts"),
  })
for (const file of [
  "package.json",
  "tsconfig.json",
  "data",
  "lib",
  "utils",
  "components",
  "hooks",
  "public",
  "scripts/lastCommitDate.json",
  "scripts/star-count.json",
  "postcss.config.js",
  "tailwind.config.ts",
])
  copy(file)
if (api) {
  copy("app/api")
  copy("app/actions")
  copy("hosting/proxy.ts", "proxy.ts")
} else {
  cpSync("app", resolve(cwd, "app"), {
    recursive: true,
    filter: (p) =>
      !/^app\/(api|prototype|preview-new-demos|actions|opengraph-image.tsx)(\/|$)/.test(
        p
      ),
  })
  copy("hosting/catalogue.tsx", "app/page.tsx")
  copy("hosting/catalogue.tsx", "app/products/page.tsx")
  copy("hosting/static-recordings.ts", "app/actions/get-recordings.ts")
  for (const name of [
    "subscribe-email",
    "increment-view-count",
    "increment-vote-count",
    "decrement-vote-count",
  ])
    copy("hosting/client.ts", `app/actions/${name}.ts`)
  copy("next-sitemap.config.js")
}
writeFileSync(
  resolve(cwd, "next.config.mjs"),
  `export default {output:'${api ? "standalone" : "export"}',experimental:{cpus:2},images:{unoptimized:true},typescript:{ignoreBuildErrors:true},outputFileTracingRoot:${JSON.stringify(process.cwd())}}`
)
function run(bin, args) {
  execFileSync(resolve("node_modules/.bin", bin), args, {
    cwd,
    stdio: "inherit",
    env: {
      ...process.env,
      NEXT_TELEMETRY_DISABLED: "1",
      NODE_ENV: "production",
    },
  })
}
run("next", ["build", "--webpack"])
const out = resolve("dist", target)
rmSync(out, { recursive: true, force: true })
if (api) {
  cpSync(resolve(cwd, ".next/standalone"), out, {
    recursive: true,
    verbatimSymlinks: true,
  })
  const app = resolve(out, ".next/split-api")
  if (!existsSync(resolve(app, "server.js"))) throw Error("Missing API server.")
  cpSync("public/fonts", resolve(app, "public/fonts"), { recursive: true })
} else {
  run("next-sitemap", [])
  cpSync(resolve(cwd, "out"), out, { recursive: true })
  for (const file of ["robots.txt", "sitemap.xml", "sitemap-0.xml"])
    if (existsSync(resolve(cwd, "public", file)))
      cpSync(resolve(cwd, "public", file), resolve(out, file))
  execFileSync(
    resolve("node_modules/.bin/tsx"),
    ["scripts/export-catalogue.ts"],
    { stdio: "inherit" }
  )
  for (const file of ["catalogue.json", "llms-full.txt"])
    cpSync("public/" + file, resolve(out, file))
  execFileSync(resolve("node_modules/.bin/tsx"), ["hosting/routes.ts"], {
    stdio: "inherit",
  })
}
