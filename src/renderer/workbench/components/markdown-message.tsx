import { defaultRehypePlugins, Streamdown, type Components, type StreamdownTranslations } from "streamdown"
import { code } from "@streamdown/code";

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

const translations = {
  copyCode: "复制代码",
  copied: "已复制",
  downloadFile: "下载文件",
  copyTable: "复制表格",
  copyTableAsCsv: "复制为 CSV",
  copyTableAsMarkdown: "复制为 Markdown",
  copyTableAsTsv: "复制为 TSV",
  downloadTable: "下载表格",
  downloadTableAsCsv: "下载为 CSV",
  downloadTableAsMarkdown: "下载为 Markdown",
  viewFullscreen: "全屏查看",
  exitFullscreen: "退出全屏",
} satisfies Partial<StreamdownTranslations>

export function MarkdownMessage({ text, streaming }: { text: string; streaming: boolean }) {
  return (
    <Streamdown
      className="markdown"
      mode={streaming ? "streaming" : "static"}
      controls
      lineNumbers
      components={components}
      rehypePlugins={rehypePlugins}
      translations={translations}
      plugins={{code}}
      skipHtml
    >
      {text}
    </Streamdown>
  )
}
