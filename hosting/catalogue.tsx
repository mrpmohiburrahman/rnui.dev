"use client"

import { Suspense, useEffect, useMemo, useState } from "react"
import { usePathname, useSearchParams } from "next/navigation"
import {
  categoriesWithCounts,
  contributorsByCount,
  mergeCounts,
  RECORDINGS_PER_CONTRIBUTOR,
} from "@/data/recording"

import { catalogueDiagnosis, filteredCatalogue } from "@/lib/catalogue-filters"
import { catalogueHeading } from "@/lib/catalogue-heading"
import { CataloguePage } from "@/components/catalogue-page"
import { formatUpdatedFull, lastCommitDate } from "@/components/last-updated"
import { getRecordings } from "@/app/actions/get-recordings"

const categories = categoriesWithCounts()
const contributors = contributorsByCount()
const updated = lastCommitDate()
const initial = mergeCounts({})
function Catalogue() {
  const home = usePathname() === "/"
  const params = useSearchParams()
  const [all, setAll] = useState(initial)
  useEffect(() => {
    void getRecordings().then(setAll)
  }, [])
  const search = params.get("search") || undefined
  const contributor = home
    ? undefined
    : params.get("contributor") || params.get("author") || undefined
  const category = home ? undefined : params.get("category") || undefined
  const filtered = useMemo(
    () => filteredCatalogue(all, { search, category, contributor }),
    [all, search, category, contributor]
  )
  return (
    <CataloguePage
      recordings={filtered}
      categories={categories}
      contributors={contributors}
      perContributor={RECORDINGS_PER_CONTRIBUTOR}
      topViewCount={Math.max(0, ...all.map((r) => r.view_count ?? 0))}
      heading={catalogueHeading({
        total: filtered.length,
        category,
        contributor,
      })}
      showHero={home && !search}
      stats={{
        recordings: all.length,
        contributors: contributors.length,
        categories: categories.length,
      }}
      diagnosis={
        filtered.length
          ? null
          : catalogueDiagnosis(all, { search, category, contributor })
      }
      sortAccessory={
        home ? (
          <time
            dateTime={updated.toISOString()}
            title={`Site update: ${updated.toUTCString()}`}
            className="basis-full self-center whitespace-nowrap font-mono text-[11px] text-t2 md:ml-auto md:basis-auto"
          >
            {formatUpdatedFull(updated)}
          </time>
        ) : null
      }
    />
  )
}
export default function StaticCatalogue() {
  return (
    <div className="max-w-full">
      <Suspense fallback={<h1>React Native UI recordings</h1>}>
        <Catalogue />
      </Suspense>
    </div>
  )
}
