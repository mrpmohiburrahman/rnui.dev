import type { Metadata } from "next"
import { ArrowUpRight, Plug } from "lucide-react"

import { CopyPrompt } from "./copy-prompt"

const endpoint = "https://www.rnui.dev/api/mcp"
const example =
  "Use the rnui tools to find three animated tab bars with source links."
const setupPrompt = `Connect my AI client to the rnui.dev MCP server.

Server name: rnui
Transport: Streamable HTTP
URL: ${endpoint}
Authentication: None

Use the setup method for this client. Keep my other MCP settings. Ask before you change my configuration. If you cannot make the change, give me the exact steps for this client.

After setup, check that you can call the rnui list_categories tool. Tell me if the call fails.`

const clients = [
  {
    name: "Claude Code",
    instruction: "Run this command in your project directory.",
    config: `claude mcp add --transport http rnui ${endpoint}`,
    docs: "https://code.claude.com/docs/en/mcp-quickstart",
  },
  {
    name: "Codex",
    instruction: "Run this command in your terminal.",
    config: `codex mcp add rnui --url ${endpoint}`,
    docs: "https://developers.openai.com/codex/mcp",
  },
  {
    name: "Cursor",
    instruction: "Add this server to .cursor/mcp.json in your project.",
    config: JSON.stringify(
      { mcpServers: { rnui: { url: endpoint } } },
      null,
      2
    ),
    docs: "https://cursor.com/docs/mcp",
  },
  {
    name: "OpenCode",
    instruction: "Run this command in your project directory.",
    config: `opencode mcp add rnui --url ${endpoint}`,
    docs: "https://opencode.ai/docs/mcp-servers/",
  },
]

export const metadata: Metadata = {
  title: "MCP",
  description: "Connect your AI client to the rnui.dev catalogue with MCP.",
  alternates: { canonical: "/mcp" },
}

export default function McpPage() {
  return (
    <div className="mx-auto max-w-[880px] pb-16 pt-4 sm:pb-24 sm:pt-10">
      <div className="grid items-end gap-6 border-b border-line pb-8 sm:pb-10 lg:grid-cols-[1fr_320px] lg:gap-12">
        <div>
          <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-widest text-acc">
            <Plug aria-hidden="true" size={15} />
            Model Context Protocol
          </p>
          <h1 className="mt-4 text-hero text-t1">
            Connect to rnui.dev with MCP
          </h1>
          <p className="mt-4 max-w-lg text-base leading-7 text-t2">
            Search the React Native UI catalogue from your AI client. Find
            Recordings, Demos, and source links without leaving your project.
          </p>
        </div>
        <dl className="min-w-0 space-y-4 rounded-xl border border-line bg-field p-4 sm:p-5">
          <div>
            <dt className="font-mono text-[11px] uppercase tracking-widest text-t2">
              Server URL
            </dt>
            <dd className="mt-1 break-all font-mono text-[13px] text-t1">
              {endpoint}
            </dd>
          </div>
          <div className="grid grid-cols-2 gap-4 border-t border-line pt-3">
            <div>
              <dt className="text-xs text-t2">Transport</dt>
              <dd className="mt-1 text-sm text-t1">Streamable HTTP</dd>
            </div>
            <div>
              <dt className="text-xs text-t2">Authentication</dt>
              <dd className="mt-1 text-sm text-t1">None</dd>
            </div>
          </div>
        </dl>
      </div>

      <section className="mt-8" aria-labelledby="setup-title">
        <h2 id="setup-title" className="text-section text-t1">
          Set up MCP with a prompt
        </h2>
        <p className="mb-4 mt-2 text-sm leading-6 text-t2">
          Copy the prompt into your AI client. Review any changes before you
          approve them.
        </p>
        <CopyPrompt prompt={setupPrompt} />
      </section>

      <section className="mt-10" aria-labelledby="manual-title">
        <h2 id="manual-title" className="text-section text-t1">
          Set up MCP manually
        </h2>
        <p className="mb-4 mt-2 text-sm leading-6 text-t2">
          Select your client. Keep your existing servers if you edit a
          configuration file.
        </p>
        <div className="divide-y divide-line rounded-xl border border-line">
          {clients.map(({ name, instruction, config, docs }) => (
            <details key={name}>
              <summary className="min-h-11 cursor-pointer rounded-lg px-4 py-3 text-sm font-medium text-t1 hover:text-acc focus-visible:outline focus-visible:outline-2 focus-visible:outline-acc sm:px-5">
                {name}
              </summary>
              <div className="min-w-0 px-4 pb-4 sm:px-5">
                <p className="text-sm leading-6 text-t2">{instruction}</p>
                <pre className="my-3 whitespace-pre-wrap break-words rounded-lg border border-line bg-field p-3 font-mono text-[13px] leading-6 text-t1">
                  <code>{config}</code>
                </pre>
                <a
                  href={docs}
                  className="inline-flex items-center gap-1 rounded-sm text-sm text-t1 underline decoration-acc underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acc"
                >
                  {name} MCP docs <ArrowUpRight aria-hidden="true" size={13} />
                </a>
              </div>
            </details>
          ))}
          <details>
            <summary className="min-h-11 cursor-pointer rounded-lg px-4 py-3 text-sm font-medium text-t1 hover:text-acc focus-visible:outline focus-visible:outline-2 focus-visible:outline-acc sm:px-5">
              Other MCP clients
            </summary>
            <p className="px-4 pb-4 text-sm leading-6 text-t2 sm:px-5">
              Open the MCP settings in your client. Add a remote server named{" "}
              <code>rnui</code>. Select Streamable HTTP. Enter the server URL
              from this page. Leave authentication blank. If the client supports
              only stdio, use a client that supports Streamable HTTP.
            </p>
          </details>
        </div>
      </section>

      <section
        className="mt-10 border-t border-line pt-7"
        aria-labelledby="verify-title"
      >
        <h2 id="verify-title" className="text-section text-t1">
          Check the connection
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-t2">
          Ask your client to call <code>list_categories</code> on{" "}
          <code>rnui</code>. The tool returns catalogue Categories and their
          Recording counts. If the server does not appear, check its URL and
          transport. Reload your client if it does not apply changes
          automatically.
        </p>
        <p className="mt-5 font-mono text-[11px] uppercase tracking-widest text-t2">
          Example request
        </p>
        <blockquote className="mt-2 border-l-2 border-acc py-1 pl-4 text-sm leading-6 text-t1">
          {example}
        </blockquote>
      </section>
    </div>
  )
}
