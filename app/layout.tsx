// app/layout.tsx
import type { ReactNode } from "react"

import "./globals.css"

import { JetBrains_Mono, Space_Grotesk } from "next/font/google"
import { allRecordings } from "@/data/catalogue"
import { metadata } from "@/data/meta-data"
import {
  categoriesWithCounts,
  contributorsByCount,
} from "@/data/recording"


import { CDN_ORIGIN } from "@/lib/cdn"
import { PostHogProvider } from "@/lib/posthog-provider"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { NavSidebar } from "@/components/nav/nav-side-bar"
import { SaveGateModal } from "@/components/sign-in-control"
import { SiteFooter } from "@/components/site-footer"
import { ShellChrome } from "@/components/site-shell"
import { SiteHeader } from "@/components/site-header"

import { ThemeProvider } from "./providers"

export { metadata }

// Both families, self-hosted at build time and served from this origin — no
// third-party font CDN hop, so no preconnect for them (the only preconnect on
// the page stays the CDN one below, which exists for Demos and Posters). The
// `variable` names are the strings tailwind.config.ts's fontFamily keys read,
// and the design-tokens test pins the two together.
//
// No `weight` key: that requests the variable font, one file per family
// covering Space Grotesk's wght 300-700 and JetBrains Mono's wght 100-800,
// rather than five static instances for the five weights the design uses.
// `display: "swap"` and `adjustFontFallback: true` are next/font's defaults;
// the latter synthesises a metric-matched fallback face so the swap moves no
// pixel, which is what lets two webfonts into a site with a 0.549 field CLS.
const grotesk = Space_Grotesk({
  subsets: ["latin"],
  display: "swap",
  adjustFontFallback: true,
  variable: "--font-grotesk",
})

const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  display: "swap",
  adjustFontFallback: true,
  variable: "--font-jetbrains",
})

export default function RootLayout({ children }: { children: ReactNode }) {
  // The rail's two lists, count-bearing: 18 Categories alphabetically, 24
  // Contributors ranked by their whole-catalogue counts (ticket 05). The counts
  // are never of the filtered result set, so a layout — which is never handed
  // searchParams — is exactly where they belong.
  const categories = categoriesWithCounts()
  const contributors = contributorsByCount()

  return (
    // suppressHydrationWarning because next-themes inlines a blocking script
    // that writes `class` and `style="color-scheme"` onto this element before
    // React hydrates, so the served html and the hydrated html cannot match. It
    // emits no attribute and moves no pixel.
    <html
      lang="en"
      className={`${grotesk.variable} ${jetbrains.variable} font-sans`}
      suppressHydrationWarning
    >
      <head>
        <link
          rel="alternate"
          type="text/plain"
          title="LLMs Index"
          href="/llms.txt"
        />
        {/* Every Demo and Poster comes from here, so warm the connection early. */}
        {CDN_ORIGIN ? (
          <>
            <link rel="preconnect" href={CDN_ORIGIN} />
            <link rel="dns-prefetch" href={CDN_ORIGIN} />
          </>
        ) : null}
      </head>
      <PostHogProvider>
        <body className="flex min-h-screen flex-col">
          <ThemeProvider
            attribute="class"
            // The device setting, on a first visit. next-themes only calls
            // matchMedia when the resolved name is literally "system", so with
            // "light" here `enableSystem` was inert on that path and a
            // dark-device visitor got light as a steady state, not a flash.
            // Nothing is persisted until the toggle is used, so this is the
            // answer for everyone who has never opened it. Dark is already
            // built; this only picks which finished appearance starts.
            defaultTheme="system"
            enableSystem
            disableTransitionOnChange
          >
            <TooltipProvider>
              {/* Which shell the route gets, and the mock's `main` gutters —
                  both live in components/site-shell.tsx, because the Recording
                  detail draws a header of its own and no rail. */}
              <ShellChrome
                header={
                  <SiteHeader
                    recordingCount={allRecordings.length}
                  />
                }
                rail={
                  <NavSidebar
                    categories={categories}
                    contributors={contributors}
                  />
                }
              >
                {children}
              </ShellChrome>
              {/* The Save gate's modal, mounted once for the whole app: the
                  header renders the sign-in control twice and two modals hide
                  each other, and some routes have no control at all. */}
              <SaveGateModal />
            </TooltipProvider>
            <Toaster richColors />
          </ThemeProvider>
          <SiteFooter />
          {process.env.NEXT_PUBLIC_CF_BEACON && (
            <script defer src="https://static.cloudflareinsights.com/beacon.min.js"
              data-cf-beacon={JSON.stringify({token: process.env.NEXT_PUBLIC_CF_BEACON})} />
          )}
        </body>
      </PostHogProvider>
    </html>
  )
}
