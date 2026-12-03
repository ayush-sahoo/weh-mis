import { afterEach, describe, expect, it, vi } from 'vitest'
import { getPortfolioNews } from './portfolio-news'

/**
 * The news archive is fetched from a raw file on another branch, which makes it
 * remote input: whatever that file says arrives here unvalidated. These cases
 * are about what happens when it is wrong, missing or hostile — the page must
 * fall back to the copy bundled at build time rather than render nothing or
 * throw.
 */

const GOOD = [
  {
    date: '2026-10-14',
    title: 'Jar raises a Series C',
    publisher: 'The Economic Times',
    url: 'https://economictimes.indiatimes.com/jar-series-c',
    entities: ['Jar'],
    summary: 'The savings app closed a round led by an existing investor.',
  },
]

function mockFetch(body: unknown, ok = true) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok,
    json: async () => body,
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  delete process.env.PORTFOLIO_NEWS_FEED_URL
})

describe('getPortfolioNews', () => {
  it('serves the published feed when it parses', async () => {
    mockFetch(GOOD)
    await expect(getPortfolioNews()).resolves.toEqual(GOOD)
  })

  it('honours PORTFOLIO_NEWS_FEED_URL over the default source', async () => {
    const fetchMock = mockFetch(GOOD)
    process.env.PORTFOLIO_NEWS_FEED_URL = 'https://example.test/news.json'
    await getPortfolioNews()
    expect(fetchMock.mock.calls[0][0]).toBe('https://example.test/news.json')
  })

  it('falls back to the bundled archive when the fetch fails outright', async () => {
    // A raw file on a branch is briefly unavailable now and then; the page must
    // not fail because of it.
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('ETIMEDOUT')),
    )
    const news = await getPortfolioNews()
    expect(Array.isArray(news)).toBe(true)
    expect(news).not.toEqual(GOOD)
  })

  it('falls back on a non-ok response rather than parsing an error page', async () => {
    mockFetch('<html>404</html>', false)
    const news = await getPortfolioNews()
    expect(Array.isArray(news)).toBe(true)
  })

  it('rejects a feed whose entries do not match the schema', async () => {
    const malformed = [{ ...GOOD[0], date: '14 October 2026' }]
    mockFetch(malformed)
    const news = await getPortfolioNews()
    expect(news).not.toEqual(malformed)
  })

  it('rejects an http url, so the archive cannot downgrade a link', async () => {
    mockFetch([{ ...GOOD[0], url: 'http://economictimes.indiatimes.com/jar' }])
    const news = await getPortfolioNews()
    expect(news.some((a) => a.url.startsWith('http://'))).toBe(false)
  })

  it('rejects duplicate urls, which would render the same story twice', async () => {
    mockFetch([GOOD[0], { ...GOOD[0], title: 'Jar raises again' }])
    const news = await getPortfolioNews()
    expect(news).not.toHaveLength(2)
  })

  it('rejects an entry with no entities, which nothing could file under', async () => {
    mockFetch([{ ...GOOD[0], entities: [] }])
    const news = await getPortfolioNews()
    expect(news.every((a) => a.entities.length > 0)).toBe(true)
  })

  it('falls back when the feed is an empty array', async () => {
    // An empty published file is more likely a mistake than real news silence,
    // so the bundled archive is preferred over an empty page.
    mockFetch([])
    const news = await getPortfolioNews()
    expect(news.length).toBeGreaterThan(0)
  })

  it('the bundled archive itself satisfies the schema', async () => {
    // If the committed fallback were malformed, every fetch failure would
    // surface it unvalidated.
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    const news = await getPortfolioNews()
    for (const article of news) {
      expect(article.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(article.url.startsWith('https://')).toBe(true)
      expect(article.title.trim()).not.toBe('')
      expect(article.publisher.trim()).not.toBe('')
      expect(article.summary.trim()).not.toBe('')
      expect(article.entities.length).toBeGreaterThan(0)
    }
    expect(new Set(news.map((a) => a.url)).size).toBe(news.length)
  })
})
