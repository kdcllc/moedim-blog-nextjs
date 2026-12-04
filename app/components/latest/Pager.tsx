import Link from 'next/link'
import { pageHref, pageWindow, type PaginationResult } from '../../lib/pagination/pagination.mjs'

const control =
	'inline-flex min-h-[2.75rem] min-w-[2.75rem] items-center justify-center gap-1 rounded-lg px-3 py-2 font-medium tabular-nums'
const linkStyle = `${control} border border-line text-accent transition-colors hover:bg-surface-muted hover:text-accent-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`
const currentStyle = `${control} bg-accent-solid text-on-accent`
const disabledStyle = `${control} border border-line text-ink-subtle`

function Chevron({ dir }: { dir: 'left' | 'right' }) {
	return (
		<svg
			aria-hidden="true"
			focusable="false"
			viewBox="0 0 20 20"
			width="16"
			height="16"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			<path d={dir === 'left' ? 'M12 4l-6 6 6 6' : 'M8 4l6 6-6 6'} />
		</svg>
	)
}

export default function Pager({ page }: { page: PaginationResult<unknown> }) {
	if (page.totalPages <= 1) return null

	const items = pageWindow(page.page, page.totalPages)

	return (
		<nav aria-label="Pagination">
			<ul className="m-0 flex list-none flex-wrap items-center justify-center gap-2 p-0">
				<li>
					{page.hasPrev && page.prevHref ? (
						<Link href={page.prevHref} rel="prev" className={linkStyle}>
							<Chevron dir="left" />
							<span className="sr-only sm:not-sr-only">Previous</span>
						</Link>
					) : (
						<span aria-disabled="true" className={disabledStyle}>
							<Chevron dir="left" />
							<span className="sr-only sm:not-sr-only">Previous</span>
						</span>
					)}
				</li>
				{items.map((item, i) => (
					<li key={item === 'gap' ? `gap-${i}` : item} aria-hidden={item === 'gap' ? 'true' : undefined}>
						{item === 'gap' ? (
							<span className="inline-flex min-h-[2.75rem] min-w-[2.75rem] items-center justify-center text-ink-subtle">
								…
							</span>
						) : item === page.page ? (
							<span aria-current="page" className={currentStyle}>
								<span className="sr-only">Page </span>
								{item}
							</span>
						) : (
							<Link href={pageHref(item)} aria-label={`Page ${item}`} className={linkStyle}>
								{item}
							</Link>
						)}
					</li>
				))}
				<li>
					{page.hasNext && page.nextHref ? (
						<Link href={page.nextHref} rel="next" className={linkStyle}>
							<span className="sr-only sm:not-sr-only">Next</span>
							<Chevron dir="right" />
						</Link>
					) : (
						<span aria-disabled="true" className={disabledStyle}>
							<span className="sr-only sm:not-sr-only">Next</span>
							<Chevron dir="right" />
						</span>
					)}
				</li>
			</ul>
		</nav>
	)
}
