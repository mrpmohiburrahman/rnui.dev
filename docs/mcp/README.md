# Catalogue MCP

The public endpoint is `https://www.rnui.dev/api/mcp` (`rnui.dev` redirects to `www.rnui.dev`, so always point MCP clients at `www.rnui.dev`). The registry name is `dev.rnui/catalogue`.
The [registry metadata](../../server.json) describes a remote service. It does not deploy the route or publish the entry.

## Connect a client

Use **Streamable HTTP**. Enter the full endpoint URL. The public catalogue design requires no API key or OAuth token.
For example, a client that uses `mcpServers` accepts this configuration after launch:

```json
{
  "mcpServers": {
    "rnui": { "url": "https://www.rnui.dev/api/mcp" }
  }
}
```

For a stdio-only client, install a reviewed version of `mcp-remote` locally. Use its executable as the bridge:

```json
{
  "mcpServers": {
    "rnui": {
      "command": "mcp-remote",
      "args": ["https://www.rnui.dev/api/mcp", "--transport", "http-only"]
    }
  }
}
```

Use the absolute executable path if the client cannot find `mcp-remote`. The bridge is a client dependency, not a catalogue package.

## Check a release

- [Client smoke test](./smoke.md): verify tool discovery and all four calls. A local pass does not verify production.
- [Maintainer wizard](./maintainer.sh): from the site directory, run `bash docs/mcp/maintainer.sh` in a terminal.

The wizard checks launch evidence. It does not change settings, send probes, deploy the site, write DNS records, or publish metadata.
Obtain separate approval before each external change. Keep only non-secret evidence in the release record.

## Rate limit

The proposed Vercel firewall rule matches the request path `/api/mcp` for all methods. Count by IP in a fixed window.
Start with 60 requests per 60 seconds. Observe the Log action for one week before enabling HTTP 429 after review.
Log mode does not block requests. The counters apply per region, not globally.

The [Vercel rate-limit documentation](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting) describes plan limits and included usage.
The research identified one rate-limit rule on Hobby and 1 million included allowed requests per month on Hobby and Pro.
Check the actual plan, remaining rule capacity, and billing terms before approval. Do not replace another rule or accept an upgrade.

If Vercel cannot apply the rule, the route already runs a zero-dependency per-instance fallback limiter (`lib/mcp/rate-limit.ts`, 60 requests per 60 seconds per IP, returning HTTP 429 with `Retry-After`).
Each function instance has a separate counter and a restart clears it. If a strict global limit is necessary, consider the Upstash free tier next.
Use a single shared counter store. Review command quotas, cost, credentials, and failure behavior before adoption. Upstash is not part of this setup.
