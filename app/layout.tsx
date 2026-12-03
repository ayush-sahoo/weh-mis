import type { Metadata } from 'next'
import { Anton, Geist_Mono, Manrope } from 'next/font/google'
import './globals.css'

// Stand-ins for the brand's PP Pangram Sans, which is not freely licensed:
// Anton for the compressed extrabold display cuts, Manrope for the geometric
// body text. Anton ships one weight only, hence the explicit weight.
const anton = Anton({ variable: '--font-anton', weight: '400', subsets: ['latin'] })
const manrope = Manrope({ variable: '--font-manrope', subsets: ['latin'] })
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] })

export const metadata: Metadata = {
  title: 'WEH Ventures — Portfolio MIS',
  description: 'Portfolio reporting and analytics for WEH Ventures.',
}

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html
      lang="en"
      className={`${manrope.variable} ${anton.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  )
}
