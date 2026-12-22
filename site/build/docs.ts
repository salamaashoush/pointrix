// Turns docs/*.md into pages, and highlights every code block when the site is built.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import MarkdownIt from 'markdown-it'
import { createCssVariablesTheme, createHighlighter } from 'shiki'
import type { Plugin } from 'vite'

const root = resolve(import.meta.dirname, '../..')
const out = resolve(root, 'site/docs')
export const SITE = 'https://salamaashoush.github.io/pointrix/'
const REPO = 'https://github.com/salamaashoush/pointrix'

const SECTIONS: Array<[title: string, pages: string[]]> = [
  ['Start', ['getting-started', 'recipes', 'frameworks', 'upgrading']],
  ['Interactions', ['draggable', 'dropzone', 'sortable', 'virtual', 'native', 'resizable', 'rotatable', 'gesturable']],
  ['Editors', ['selectable', 'group', 'viewport', 'canvas']],
  ['More', ['overlay', 'modifiers', 'instances', 'accessibility']],
  ['Background', ['performance', 'comparison']],
]
export const EXAMPLES = ['design', 'dashboard', 'timeline', 'crop', 'form', 'canvas', 'webgl', 'planner']
export const PAGES = SECTIONS.flatMap(([, pages]) => pages)

const highlighter = await createHighlighter({
  themes: [createCssVariablesTheme({ name: 'site', variablePrefix: '--code-' })],
  langs: ['ts', 'tsx', 'vue', 'svelte', 'html', 'bash'],
})
const highlight = (code: string, lang: string) => highlighter.codeToHtml(code, { lang: lang || 'ts', theme: 'site' })

const escape = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
/** As GitHub makes them, so links work in both places. */
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .trim()
    .replace(/\s/g, '-')

/**
 * Safari can run a module before the styles of the page are there, and whatever that measures stays wrong. An
 * inline script waits for the style sheets above it in every browser, and so do the events after it.
 */
export const afterStyles: Plugin = {
  name: 'after-styles',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler: (html) =>
      html.replace(/\s*<script type="module" crossorigin src="([^"]+)"><\/script>([^]*?)<\/head>/, (_, src, rest) => {
        const start = `const s=document.createElement('script');s.type='module';s.crossOrigin='';s.src='${src}';document.head.append(s)`
        return `\n    <link rel="modulepreload" crossorigin href="${src}">${rest}  <script>addEventListener('DOMContentLoaded',()=>{${start}})</script>\n  </head>`
      }),
  },
}

interface Entry {
  page: string
  heading: string
  url: string
  text: string
}
interface Page {
  name: string
  title: string
  description: string
  source: string
  html: string
  headings: Array<{ id: string; text: string }>
  entries: Entry[]
}

function render(name: string): Page {
  const file = readFileSync(resolve(root, `docs/${name}.md`), 'utf8')
  const [, head, source] = /^---\n([^]*?)\n---\n([^]*)$/.exec(file)!
  const meta = (key: string) => new RegExp(`^${key}: (.*)$`, 'm').exec(head)![1]
  const md = new MarkdownIt({ html: true, highlight })
  const headings: Page['headings'] = []
  const title = meta('title')
  const entries: Entry[] = [{ page: title, heading: title, url: `${name}/`, text: meta('description') }]

  md.core.ruler.push('site', (state) => {
    state.tokens.forEach((token, i) => {
      const next = state.tokens[i + 1]
      if (token.type === 'heading_open') {
        const text = next.children!.map((c) => c.content).join('')
        const id = slug(text)
        token.attrSet('id', id)
        if (token.tag === 'h2') headings.push({ id, text })
        if (token.tag !== 'h1') entries.push({ page: title, heading: text, url: `${name}/#${id}`, text: '' })
      } else if (token.type === 'inline') {
        entries.at(-1)!.text += ` ${token.content.replace(/[`*|[\]]|\(\S+\.md\S*\)/g, '')}`
        for (const child of token.children ?? []) {
          const href = child.attrGet('href') as string | null
          const local = href && /^([\w-]+)\.md(#.*)?$/.exec(href)
          if (local) child.attrSet('href', `../${local[1]}/${local[2] ?? ''}`)
        }
      }
    })
  })
  // On a phone each row of a wide table becomes a block, where a cell says which column it is.
  md.core.ruler.push('labels', (state) => {
    let columns: string[] = []
    let cell = 0
    state.tokens.forEach((token, i) => {
      if (token.type === 'thead_open') columns = []
      else if (token.type === 'th_open') columns.push(state.tokens[i + 1].content)
      else if (token.type === 'tr_open') cell = 0
      else if (token.type === 'td_open') {
        const empty = !state.tokens[i + 1].content
        if (columns.length > 3) token.attrSet('data-label', empty ? '' : columns[cell])
        cell++
      }
    })
  })
  // Wide tables scroll on their own, and can be reached with the keyboard.
  md.renderer.rules.table_open = () => '<div class="table" tabindex="0"><table>\n'
  md.renderer.rules.table_close = () => '</table></div>\n'

  const html = md
    .render(source)
    .replace(/<!-- demo: (\w+) -->/g, '<div class="demo" data-demo="$1"></div>')
    .replace(/(<h[23] id="([^"]+)">)([^]*?)(<\/h[23]>)/g, '$1<a class="anchor" href="#$2">$3</a>$4')
  return { name, title, description: meta('description'), source: source.trim(), html, headings, entries }
}

const version: string = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')).version

function write(): Page[] {
  const pages = PAGES.map(render)
  const layout = readFileSync(resolve(root, 'site/docs.html'), 'utf8')
  const by = new Map(pages.map((p) => [p.name, p]))
  pages.forEach((page, i) => {
    const nav = SECTIONS.map(
      ([title, names]) =>
        `<h2>${title}</h2><ul>${names
          .map(
            (n) =>
              `<li><a href="../${n}/"${n === page.name ? ' aria-current="page"' : ''}>${escape(by.get(n)!.title)}</a></li>`,
          )
          .join('')}</ul>`,
    ).join('')
    const step = (p: Page | undefined, label: string, rel: string) =>
      p ? `<a rel="${rel}" href="../${p.name}/"><small>${label}</small>${escape(p.title)}</a>` : '<span></span>'
    const values: Record<string, string> = {
      title: escape(page.title),
      description: escape(page.description),
      url: `${SITE}docs/${page.name}/`,
      nav,
      content: page.html,
      toc: page.headings.map((h) => `<li><a href="#${h.id}">${escape(h.text)}</a></li>`).join(''),
      steps: step(pages[i - 1], 'Before', 'prev') + step(pages[i + 1], 'Next', 'next'),
      edit: `${REPO}/edit/main/docs/${page.name}.md`,
    }
    mkdirSync(resolve(out, page.name), { recursive: true })
    writeFileSync(
      resolve(out, page.name, 'index.html'),
      layout.replace(/\{\{(\w+)\}\}/g, (_, key) => values[key]),
    )
  })
  return pages
}

export function docs(): Plugin {
  // Only what this plugin wrote.
  rmSync(out, { recursive: true, force: true })
  let pages = write()
  const id = '\0virtual:search'
  let base = '/'
  return {
    name: 'docs',
    configResolved(config) {
      base = config.base
    },
    resolveId: (source) => (source === 'virtual:search' ? id : undefined),
    load: (source) => (source === id ? `export default ${JSON.stringify(pages.flatMap((p) => p.entries))}` : undefined),
    configureServer(server) {
      const files = resolve(root, 'docs')
      server.watcher.add([files, resolve(root, 'site/docs.html')])
      server.watcher.on('change', (file) => {
        if (!file.startsWith(files) && !file.endsWith('site/docs.html')) return
        pages = write()
        server.ws.send({ type: 'full-reload' })
      })
    },
    transformIndexHtml: {
      order: 'pre',
      handler: (html) =>
        html
          .replaceAll('%VERSION%', version)
          // Vite does this for files, and not for links between pages.
          .replace(/(<a [^>]*?href=")\/(?!\/)/g, `$1${base}`)
          // The site can be ahead of npm.
          .replace(/<!-- if unreleased -->([^]*?)<!-- end -->/g, version.startsWith('1.') ? '$1' : '')
          .replace(/<pre data-code="(\w+)">([^]*?)<\/pre>/g, (_, lang, code) => {
            const text = code.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim()
            return highlight(text, lang)
          }),
    },
    generateBundle() {
      const emit = (fileName: string, source: string) => this.emitFile({ type: 'asset', fileName, source })
      const urls = ['', 'examples/', ...EXAMPLES.map((e) => `examples/${e}/`), ...PAGES.map((p) => `docs/${p}/`)]
      emit(
        'sitemap.xml',
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls
          .map((u) => `<url><loc>${SITE}${u}</loc></url>`)
          .join('')}</urlset>\n`,
      )
      emit(
        'llms.txt',
        `# pointrix\n\n> Drag, drop, resize, sort and pinch for the web. No dependencies, with bindings for React, Vue, Svelte, Solid and barq.\n\nEverything in one file: ${SITE}llms-full.txt\n\n## Docs\n\n${pages
          .map((p) => `- [${p.title}](${SITE}docs/${p.name}/): ${p.description}`)
          .join('\n')}\n`,
      )
      emit(
        'llms-full.txt',
        `${pages.map((p) => p.source.replace(/<!-- demo: \w+ -->\n\n/g, '')).join('\n\n---\n\n')}\n`,
      )
    },
  }
}
