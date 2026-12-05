# Client smoke test

Use an MCP client, not a browser GET or an HTTP health check. An HTTP 200 can contain a tool error.
Use the same client and endpoint for the full test.

## Select the target

- **Local:** Use `http://127.0.0.1:3000/api/mcp` only with a running, isolated test server. Mock the counts read or use a local test backend. Block external service access. A loopback URL alone does not isolate Firestore.
- **Production:** Stop unless the maintainer approved the exact deployment and the read-only test. Use `https://rnui.dev/api/mcp` only after that deployment. A preview result does not verify this URL.

## Run the client

The example uses an installed [MCP Inspector](https://modelcontextprotocol.io/docs/tools/inspector) CLI. No package download is part of the test.
Check `node --version` against the installed Inspector's requirements. Check `mcp-inspector --help` for CLI support.
Start in a new Bash shell. Set `endpoint` to the selected URL explicitly:

```bash
endpoint='http://127.0.0.1:3000/api/mcp'
inspect() { mcp-inspector --cli "$endpoint" --transport http "$@"; }
inspect --method tools/list
```

Require exactly `search`, `fetch`, `list_categories`, and `list_contributors`. Inspect each input schema.
Require `readOnlyHint: true` and `openWorldHint: false` for each tool.

```bash
inspect --method tools/call --tool-name list_categories
inspect --method tools/call --tool-name list_contributors
inspect --method tools/call --tool-name search --tool-arg 'query=Add to cart'
```

1. Check that `list_categories` returns 18 names with whole-catalogue counts, including `Buttons`.
2. Check that `list_contributors` returns Contributor names with counts. The total must equal the Category total.
3. Check that `search` returns one to ten snippets. Find the `Add to cart` Recording by Pushkar Tandon.
4. Copy its `id` from the result, not from the source data.

```bash
read -r -p 'Recording id from search: ' recording_id
inspect --method tools/call --tool-name fetch --tool-arg "id=$recording_id"
```

5. Compare the returned `id`, caption, Contributor, and Category with the selected snippet.
6. Check for Demo, Poster, JPEG still, page, and source URLs. Do not request those URLs.
7. Check the licence and the view and vote counts. An unknown licence is valid.
8. For each call, require a successful result without `isError: true` or a JSON-RPC error.
9. Check the text block is readable, not raw JSON: numbered caption, Description, `Source:` page URL, `Browse all other animations from the same creator:` link, `Creator:` name with GitHub, LinkedIn, and Twitter links when present.
10. Check `structuredContent` matches the tool output schema and carries a `ttlMs` cache hint.

## Record the result

Record the UTC time, endpoint, build identifier, client version, four tool names, list totals, search count, and fetched Recording ID.
Record each mismatch. Stop at the first failure. Do not record headers, tokens, or private keys.
Only four successful calls at the approved production URL verify production. Namespace ownership and firewall enforcement require separate evidence.
