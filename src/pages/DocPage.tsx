import type { ReactNode } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Stack, Row } from '@/components/pouf/layout'
import { Heading, Text, Eyebrow } from '@/components/pouf/text'
import { Card } from '@/components/pouf/surface'
import { Badge } from '@/components/pouf/media'
import { sectionMeta, slugify, type Page } from '@/lib/content'
import { href } from '@/lib/base'

const tone = (stage: string) =>
  stage === 'running' ? 'info' : stage === 'analysis' ? 'warn' : stage === 'design' ? 'idle' : 'up'

/** The text ReactMarkdown puts inside a heading, flattened to a string. */
const flatten = (node: ReactNode): string => {
  if (Array.isArray(node)) return node.map(flatten).join('')
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  const props = (node as { props?: { children?: ReactNode } } | null)?.props
  return props?.children ? flatten(props.children) : ''
}

// `##` headings get the id content.ts already computes, so a fragment in a
// deep link lands on the section instead of the top of the page (#12). The slug
// is the same function, so the table of contents and the anchors cannot drift.
const components: Components = {
  h2: ({ children }) => <h2 id={slugify(flatten(children))}>{children}</h2>,
  // Markdown links are written root-absolute (`/studies/x/`), which is the
  // author's mental model; the Pages mount has to be prefixed at render time or
  // every internal link 404s in production while working in dev (#12).
  a: ({ href: target, children, ...props }) => (
    <a {...props} href={target && target.startsWith('/') ? href(target) : target}>
      {children}
    </a>
  ),
}

export function DocPage({ page }: { page: Page }) {
  const meta = sectionMeta(page.section)
  return (
    <Stack gap={5}>
      <Stack gap={2}>
        <Eyebrow>{meta.label}</Eyebrow>
        <Heading level={1}>{page.title}</Heading>
        <Text muted>{page.description}</Text>
        <Row gap={3} align="center" wrap>
          <Badge tone={tone(page.stage)}>{page.stage}</Badge>
          <Text size="sm" muted mono>
            updated {page.updated}
          </Text>
        </Row>
      </Stack>

      <Card>
        <div className="prose-pouf">
          <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
            {page.body.replace(/^\s*#\s+[^\n]*\n/, '')}
          </ReactMarkdown>
        </div>
      </Card>

      <Text size="sm" muted>
        <a href={href(`/${page.section}`)}>← All of {meta.label.toLowerCase()}</a>
      </Text>
    </Stack>
  )
}
