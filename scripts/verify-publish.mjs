#!/usr/bin/env node
/**
 * The publish gate. Same job as the parent seed's: refuse to publish an output
 * that would 404, link nowhere, or leak the machine it was built on.
 */
import { access, readdir, readFile, stat } from 'node:fs/promises'
import { join, relative } from 'node:path'

import { readState } from './rotation-state.mjs'

const DIST = 'dist'
const failures = []
const notes = []
const fail = (check, detail) => failures.push({ check, detail })

const walk = async (dir) => {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...(await walk(full)))
    else out.push(full)
  }
  return out
}

const readText = (file) => readFile(file, 'utf8').catch(() => '')
const files = await walk(DIST)
const rel = files.map((file) => relative(DIST, file))

// 1. base path agrees with package.json homepage
const pkg = JSON.parse(await readText('package.json'))
const expectedBase = new URL(pkg.homepage).pathname
const indexHtml = await readText(join(DIST, 'index.html'))
if (!indexHtml.includes(`${expectedBase}assets/`)) {
  fail('base-path', `index.html does not load assets from ${expectedBase}assets/`)
}

// 2. no placeholders, secrets or machine paths
const placeholder = /\b(?:TODO|FIXME|lorem ipsum)\b|example\.com/i
const secrets = [
  [/\/Users\/[A-Za-z0-9._-]+/, 'an absolute macOS home path'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'an AWS key id'],
  [/\b(?:password|secret|token)\s*[:=]\s*["'][^"']{8,}["']/i, 'a hardcoded credential'],
]
for (const file of rel.filter((name) => name.endsWith('.html'))) {
  const html = await readText(join(DIST, file))
  if (placeholder.test(html)) fail('placeholder', `${file} contains placeholder text`)
  for (const [pattern, what] of secrets) if (pattern.test(html)) fail('secret', `${file} contains ${what}`)
}
for (const file of rel.filter((name) => name.endsWith('.map'))) fail('sourcemap', `${file} is a source map`)

// 3. every page has its own shell, and the shell carries the page
const contentFiles = (await walk('src/content')).filter((file) => file.endsWith('.md'))
const routes = [
  ...new Set(contentFiles.map((file) => relative('src/content', file).split('/')[0])),
  ...contentFiles.map((file) => relative('src/content', file).replace(/\.md$/, '')),
]
for (const route of routes) {
  try {
    await access(join(DIST, route, 'index.html'))
  } catch {
    fail('route-shell', `dist/${route}/index.html is missing`)
  }
}
for (const route of ['index.html', '404.html']) {
  const html = await readText(join(DIST, route))
  if (!/<h1[\s>]/i.test(html)) fail('prerender', `dist/${route} has no <h1> in the initial HTML`)
}
for (const route of routes) {
  const html = await readText(join(DIST, route, 'index.html'))
  if (!/<h1[\s>]/i.test(html)) fail('prerender', `dist/${route}/index.html has no <h1>`)
}

// 4. internal links resolve
const known = new Set(['/', ...routes.map((route) => `/${route}`)])
const llms = await readText(join(DIST, 'llms.txt'))
for (const file of contentFiles) {
  const source = await readText(file)
  for (const match of source.matchAll(/\]\((\/[^)\s]*)\)/g)) {
    const target = match[1].replace(/#.*$/, '').replace(/\/$/, '') || '/'
    if (!known.has(target)) fail('link', `${file} links to ${match[1]}, which is not a route`)
  }
}

// 3b. every root-relative reference sits under the Pages mount (#12)
// A Markdown link is written `/studies/x/`; the renderer has to prefix the
// mount. A built page that still says `/studies/x/` is a link that works in dev
// and 404s in production, so the shell is checked, not the source.
const rootRefs = []
for (const file of rel.filter((name) => name.endsWith('.html'))) {
  const html = await readText(join(DIST, file))
  for (const match of html.matchAll(/(?:href|src)="(\/[^"]*)"/g)) {
    rootRefs.push({ file, ref: match[1] })
  }
}
for (const { file, ref } of rootRefs) {
  if (ref !== expectedBase.slice(0, -1) && !ref.startsWith(expectedBase)) {
    fail('base-path', `${file} references ${ref}, which escapes the mount ${expectedBase}`)
  }
}

// 4b. every fragment names a heading on the page it points at (#12)
// The headings array in content.ts is derived from the same body text, so the
// guard recomputes the slugs from the files rather than trusting a rendering.
const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
const headingIds = new Map()
for (const file of contentFiles) {
  const source = await readText(file)
  const route = `/${relative('src/content', file).replace(/\.md$/, '')}`
  headingIds.set(route, new Set([...source.matchAll(/^##\s+(.+)$/gm)].map((m) => slug(m[1].trim()))))
}
const withoutFragment = (path) => {
  const clean = path.replace(/#.*$/, '').replace(/\/+$/, '')
  return clean || '/'
}
for (const file of contentFiles) {
  const source = await readText(file)
  const route = `/${relative('src/content', file).replace(/\.md$/, '')}`
  for (const match of source.matchAll(/\]\((\/[^)\s]*#[^)\s]+)\)/g)) {
    const [path, fragment] = match[1].split('#')
    const target = withoutFragment(path)
    if (!headingIds.get(target)?.has(fragment)) {
      fail('fragment', `${file} links to ${match[1]}, which is not a heading on ${target}`)
    }
  }
  for (const match of source.matchAll(/\]\(#([^)\s]+)\)/g)) {
    if (!headingIds.get(route)?.has(match[1])) {
      fail('fragment', `${file} links to #${match[1]}, which is not a heading on this page`)
    }
  }
}
// The ids have to reach the shipped HTML, not only the source model.
for (const [route, ids] of headingIds) {
  if (!ids.size) continue
  const html = await readText(join(DIST, route.replace(/^\//, ''), 'index.html'))
  for (const id of ids) {
    if (!html.includes(`id="${id}"`)) {
      fail('fragment', `dist${route}/index.html has no id="${id}" — the heading renderer lost the anchor`)
    }
  }
}

// 5. llms.txt lists every page
for (const file of contentFiles) {
  const route = relative('src/content', file).replace(/\.md$/, '')
  const title = /^title:\s*(.+)$/m.exec(await readText(file))?.[1]?.trim().replace(/^["']|["']$/g, '')
  if (title && !llms.includes(title)) fail('llms', `${file} ("${title}") is not in llms.txt`)
  if (!llms.includes(`/${route}/`)) fail('llms', `${route} is not listed in llms.txt`)
}

// 6. the upstream rules are vendored, hashed, and overridden on the record
const { createHash } = await import('node:crypto')
const rules = await readText('upstream/rules.md')
const manifest = JSON.parse((await readText('upstream/manifest.json')) || 'null')
if (!rules) {
  fail('rules', 'upstream/rules.md is missing — run node scripts/sync-upstream.mjs')
} else {
  const ids = new Set([...rules.matchAll(/^- (RULES-\d+):/gm)].map((match) => match[1]))
  if (!ids.size) fail('rules', 'upstream/rules.md defines no rules')
  if (!manifest) {
    fail('rules', 'upstream/manifest.json is missing')
  } else {
    const hash = createHash('sha256').update(rules).digest('hex')
    if (hash !== manifest.sha256) fail('rules', 'upstream/rules.md does not match its manifest hash')
  }
  const overrides = await readText('upstream/overrides.md')
  for (const match of overrides.matchAll(/^- (RULES-\d+):\s*(.+)$/gm)) {
    if (!ids.has(match[1])) fail('rules', `override names ${match[1]}, which upstream does not define`)
    if (match[2].trim().length < 20) fail('rules', `override for ${match[1]} has no reason`)
  }
  if (!(await readText(join(DIST, 'rules.md')))) fail('rules', 'dist/rules.md is not published')
}

// 7. the rotation record is served, and it is the ledger's state
// The seed decides its updates from `upstream/rotations.jsonl`. Publishing that
// decision is what makes "this seed manages its own updates" checkable rather
// than asserted, and comparing it here means the page and the ledger cannot
// disagree about the rung.
const ledger = readState()
const published = JSON.parse((await readText(join(DIST, 'rotations.json'))) || 'null')
if (!published) {
  fail('rotation', 'dist/rotations.json is not published — the build did not copy the record')
} else {
  if (published.state !== ledger.state) {
    fail('rotation', `the site publishes ${published.state} while the ledger derives ${ledger.state}`)
  }
  if ((published.head ?? null) !== (ledger.head ?? null)) {
    fail('rotation', `the site publishes head ${published.head ?? 'none'} while the ledger is at ${ledger.head ?? 'none'}`)
  }
  if (published.rotations !== ledger.rotations) {
    fail('rotation', `the site publishes ${published.rotations} rotation(s) while the ledger holds ${ledger.rotations}`)
  }
  if (ledger.gaps.length) fail('rotation', `the id sequence has a gap: ${ledger.gaps.join(', ')}`)
}

// 8. the publish workflow runs on the current LTS (RULES-10)
const NODE_LTS_ACTION_MAJORS = {
  checkout: 5,
  'setup-node': 5,
  'configure-pages': 6,
  'upload-pages-artifact': 5,
  'deploy-pages': 5,
  'upload-artifact': 6,
  'download-artifact': 7,
}
let workflowFiles = []
try {
  workflowFiles = (await readdir('.github/workflows')).filter((f) => /\.ya?ml$/.test(f))
} catch {
  workflowFiles = []
}
if (!workflowFiles.length) fail('workflow', 'no .github/workflows/*.yml — the deploy is not checked in')
for (const name of workflowFiles) {
  const text = await readText(join('.github/workflows', name))
  for (const match of text.matchAll(/uses:\s*actions\/([a-z0-9-]+)@v(\d+)/g)) {
    const minimum = NODE_LTS_ACTION_MAJORS[match[1]]
    if (minimum && Number(match[2]) < minimum) {
      fail('workflow', `${name}: actions/${match[1]}@v${match[2]} runs on an older Node; use v${minimum} or later (RULES-10)`)
    }
  }
}

// 9. size sanity
const total = (await Promise.all(files.map(async (file) => (await stat(file)).size))).reduce((a, b) => a + b, 0)
if (total > 8 * 1024 * 1024) fail('size', `dist/ is ${(total / 1024 / 1024).toFixed(1)}MB, over 8MB`)
notes.push(`${rel.length} files, ${(total / 1024).toFixed(0)}KB total`)

if (failures.length) {
  console.error('guard: refused to publish\n')
  for (const { check, detail } of failures) console.error(`  [${check}] ${detail}`)
  console.error('\nNothing was published. Fix the checks above and rebuild.')
  process.exit(1)
}

console.log(`guard: clean — ${notes.join(' · ')}`)
