import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { PageHeader } from '@/components/shell'
import { Card } from '@/components/ui/card'
import { requireWehAdmin } from '@/lib/auth'
import { getPortfolioNews } from '@/lib/portfolio-news'

export const metadata: Metadata = { title: 'Portfolio News | WEH Ventures' }
export const instant = false

const PATH = '/portfolio/news'
const PAGE_SIZE = 24
const dateFormat = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeZone: 'UTC',
})

function pageHref(entity: string, year: string, page: number) {
  const query = new URLSearchParams()
  if (entity) query.set('entity', entity)
  if (year) query.set('year', year)
  if (page > 1) query.set('page', String(page))
  return query.size ? PATH + '?' + query.toString() : PATH
}

const control =
  'rounded-md border border-border bg-surface px-3 py-2 text-sm text-fg focus-visible:outline-2 focus-visible:outline-accent-strong'
const pageButton = control + ' inline-flex items-center gap-1 hover:bg-surface-2'

export default async function PortfolioNewsPage({ searchParams }: PageProps<'/portfolio/news'>) {
  await requireWehAdmin()
  const articles = [...await getPortfolioNews()].sort(
    (a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title),
  )
  const entities = [...new Set(articles.flatMap((article) => article.entities))].sort()
  const years = [...new Set(articles.map((article) => article.date.slice(0, 4)))]
  const { entity: entityParam, year: yearParam, page: pageParam } = await searchParams
  const entity = entities.find((label) => label === entityParam) ?? ''
  const year = years.find((label) => label === yearParam) ?? ''
  const filtered = articles.filter(
    (article) => (!entity || article.entities.includes(entity)) && (!year || article.date.startsWith(year)),
  )
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const requestedPage = typeof pageParam === 'string' && /^\d+$/.test(pageParam) ? Number(pageParam) : 1
  const page = Math.min(pages, Math.max(1, requestedPage))
  const offset = (page - 1) * PAGE_SIZE

  return (
    <>
      <PageHeader title="Portfolio News" subtitle="Public coverage of WEH Ventures and its portfolio companies." />
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <form action={PATH} className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-xs text-fg-muted">
            Fund or company
            <select className={control + ' max-w-full'} name="entity" defaultValue={entity}>
              <option value="">All coverage</option>
              {entities.map((label) => <option key={label}>{label}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-fg-muted">
            Year
            <select className={control} name="year" defaultValue={year}>
              <option value="">All years</option>
              {years.map((label) => <option key={label}>{label}</option>)}
            </select>
          </label>
          <button type="submit" className={control + ' hover:bg-surface-2'}>Apply</button>
          {(entity || year) && <Link href={PATH} className="px-2 py-2 text-sm text-fg-muted hover:text-fg">Clear</Link>}
        </form>
        <p className="text-xs text-fg-muted">
          {filtered.length} {filtered.length === 1 ? 'article' : 'articles'} · Newest first
        </p>
      </div>
      {filtered.length ? (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.slice(offset, offset + PAGE_SIZE).map((article) => (
            <li key={article.url} className="min-w-0">
              <Card className="h-full transition-colors hover:bg-surface-2 focus-within:bg-surface-2">
                <article className="flex h-full flex-col p-4">
                  <p className="mb-2 text-xs font-medium text-accent-strong">{article.entities.join(' · ')}</p>
                  <h2 className="mb-2 text-base leading-snug font-semibold text-fg">
                    <a
                      href={article.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-sm decoration-accent-strong underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-accent-strong"
                    >
                      {article.title}
                      <ArrowUpRight className="ml-1 inline size-4 text-fg-muted" aria-hidden />
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  </h2>
                  <p className="mb-4 text-sm leading-relaxed text-fg-muted">{article.summary}</p>
                  <p className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border pt-3 text-xs text-fg-muted">
                    <span>{article.publisher}</span>
                    <time dateTime={article.date}>{dateFormat.format(new Date(article.date))}</time>
                  </p>
                </article>
              </Card>
            </li>
          ))}
        </ul>
      ) : (
        <Card className="p-6 text-sm text-fg-muted">No articles match these filters.</Card>
      )}
      {pages > 1 && (
        <nav aria-label="News pages" className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm text-fg-muted">Page {page} of {pages}</span>
          <div className="flex gap-2">
            {page > 1 && (
              <Link href={pageHref(entity, year, page - 1)} className={pageButton}>
                <ChevronLeft className="size-4" aria-hidden /> Previous
              </Link>
            )}
            {page < pages && (
              <Link href={pageHref(entity, year, page + 1)} className={pageButton}>
                Next <ChevronRight className="size-4" aria-hidden />
              </Link>
            )}
          </div>
        </nav>
      )}
    </>
  )
}
