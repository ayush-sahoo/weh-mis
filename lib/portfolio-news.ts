import { z } from 'zod'
import archive from '@/data/portfolio-news/articles.json'

const articleSchema = z.object({
  date: z.iso.date(),
  title: z.string().trim().min(1),
  publisher: z.string().trim().min(1),
  url: z.url({ protocol: /^https$/ }),
  entities: z.array(z.string().trim().min(1)).min(1),
  summary: z.string().trim().min(1),
})

const portfolioNewsSchema = z.array(articleSchema).refine(
  (articles) => new Set(articles.map((article) => article.url)).size === articles.length,
  'Article URLs must be unique',
)

export async function getPortfolioNews() {
  const feedUrl = process.env.PORTFOLIO_NEWS_FEED_URL ??
    'https://raw.githubusercontent.com/ayush-sahoo/weh-mis/refs/heads/codex/portfolio-news-feed/data/portfolio-news/articles.json'

  try {
    const response = await fetch(feedUrl, {
      next: { revalidate: 900 },
      signal: AbortSignal.timeout(3500),
    })
    if (response.ok) {
      const result = portfolioNewsSchema.safeParse(await response.json())
      if (result.success && result.data.length) return result.data
    }
  } catch {
    // Serve the bundled archive if the published feed is temporarily unavailable.
  }

  return archive
}
