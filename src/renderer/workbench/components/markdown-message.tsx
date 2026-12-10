import { defaultRehypePlugins, Streamdown, type Components } from "streamdown"

const rehypePlugins = [defaultRehypePlugins.sanitize, defaultRehypePlugins.undoubleClobberPrefix, defaultRehypePlugins.harden]
const components: Components = {
  a: ({ href, children, title }) => {
    const url = href ? URL.parse(href) : null
    if (!url || (url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password) {
      return <>{children}</>
    }
    return <a href={url.href} title={title} target="_blank" rel="noreferrer noopener" className="font-medium text-focus underline underline-offset-2">{children}</a>
  },
  img: ({ alt }) => <>{alt}</>,
}

export function MarkdownMessage({ text, streaming }: { text: string; streaming: boolean }) {
  return (
    <Streamdown
      className="markdown"
      mode={streaming ? "streaming" : "static"}
      controls={false}
      lineNumbers={false}
      components={components}
      rehypePlugins={rehypePlugins}
      skipHtml
    >
      {text}
    </Streamdown>
  )
}
