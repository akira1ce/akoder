import type { ComposerPart } from "../types.ts"

export function composerPrompt(parts: readonly ComposerPart[]): string {
  return parts.map((part, index) => {
    if (typeof part === "string") return part
    const before = parts[index - 1]
    const after = parts[index + 1]
    const prefix = typeof before === "string" && /\S$/.test(before) ? " " : ""
    const suffix = after !== undefined && (typeof after !== "string" || /^\S/.test(after)) ? " " : ""
    const path = /[\s"\\]/.test(part.path) ? JSON.stringify(part.path) : part.path
    return prefix + path + suffix
  }).join("").trim()
}

export function writeComposerParts(editor: HTMLElement, parts: readonly ComposerPart[]) {
  editor.replaceChildren(...parts.map((part) => {
    if (typeof part === "string") return part
    const chip = editor.ownerDocument.createElement("span")
    chip.setAttribute("contenteditable", "false")
    chip.dataset.filePath = part.path
    chip.title = part.path
    chip.textContent = part.name
    chip.className = "mx-0.5 inline-block max-w-full select-all truncate rounded-md bg-focus/10 px-1.5 align-bottom text-xs leading-6 font-medium text-info"
    return chip
  }))
}

export function readComposerParts(editor: ParentNode): ComposerPart[] {
  const parts: ComposerPart[] = []
  function addText(text: string) {
    if (!text) return
    const previous = parts.at(-1)
    if (typeof previous === "string") parts[parts.length - 1] = previous + text
    else parts.push(text)
  }
  function read(container: ParentNode) {
    let previousWasBlock = false
    for (const node of container.childNodes) {
      const element = node instanceof HTMLElement ? node : null
      const block = element?.tagName === "DIV" || element?.tagName === "P"
      if (node.previousSibling && (block || previousWasBlock)) addText("\n")
      previousWasBlock = block
      if (node.nodeType === Node.TEXT_NODE) addText((node.textContent ?? "").replaceAll("\u00a0", " "))
      else if (element?.dataset.filePath) parts.push({ path: element.dataset.filePath, name: element.textContent ?? "" })
      else if (element?.tagName === "BR") {
        if (node.nextSibling) addText("\n")
      } else if (element) read(element)
    }
  }
  read(editor)
  return parts
}

export function composerSelection(editor: HTMLElement): Range | null {
  const selection = editor.ownerDocument.getSelection()
  if (!selection?.rangeCount) return null
  const range = selection.getRangeAt(0)
  return editor.contains(range.commonAncestorContainer) ? range.cloneRange() : null
}

export function fileMentionAtCaret(editor: HTMLElement): { query: string; range: Range } | null {
  const range = composerSelection(editor)
  if (!range?.collapsed) return null
  let { startContainer: node, startOffset: offset } = range
  if (node.nodeType !== Node.TEXT_NODE && offset > 0) {
    node = node.childNodes[offset - 1]
    offset = node.textContent?.length ?? 0
  }
  if (node.nodeType !== Node.TEXT_NODE || node.parentElement?.closest("[data-file-path]")) return null
  const match = /(?:^|[^a-z0-9_@./\\-])@([^\s@]*)$/i.exec(node.textContent?.slice(0, offset) ?? "")
  if (!match) return null
  const query = match[1]
  range.setStart(node, offset - query.length - 1)
  range.setEnd(node, offset)
  return { query, range }
}

export function insertComposerParts(editor: HTMLElement, range: Range, parts: readonly ComposerPart[]) {
  const document = editor.ownerDocument
  const content = document.createElement("div")
  writeComposerParts(content, parts)
  const selection = document.activeElement === editor ? document.getSelection() : null
  if (selection) {
    const locked = editor.getAttribute("contenteditable") === "false"
    if (locked) editor.setAttribute("contenteditable", "true")
    try {
      selection.removeAllRanges()
      selection.addRange(range)
      const plain = parts.length === 1 && typeof parts[0] === "string" ? parts[0] : null
      // Chromium records editing commands in its native undo history.
      if (document.execCommand?.(plain === null ? "insertHTML" : "insertText", false, plain ?? content.innerHTML)) return
    } finally {
      if (locked) editor.setAttribute("contenteditable", "false")
    }
  }
  const last = content.lastChild
  if (!last) return
  const fragment = document.createDocumentFragment()
  fragment.append(...content.childNodes)
  range.deleteContents()
  range.insertNode(fragment)
  if (selection) {
    range.setStartAfter(last)
    range.collapse(true)
    selection.removeAllRanges()
    selection.addRange(range)
  }
}
