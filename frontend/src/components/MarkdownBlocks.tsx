import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeRaw from 'rehype-raw'
import { memo } from 'react'

const remarkPlugins = [remarkGfm]
const rehypePlugins = [rehypeRaw]

/**
 * 流式 Markdown：按空行切成块，已完成块 memo 不重渲染，只有最后一块随流更新。
 * 未闭合的围栏代码块补一个闭合标记，避免解析成散落的段落。
 */
function splitBlocks(markdown: string): string[] {
  const lines = markdown.split('\n')
  const blocks: string[] = []
  let current: string[] = []
  let inFence = false

  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence
    if (!inFence && line.trim() === '' && current.length) {
      blocks.push(current.join('\n'))
      current = []
      continue
    }
    current.push(line)
  }
  if (current.length) blocks.push(current.join('\n'))
  return blocks
}

function normalize(last: string): string {
  // 未闭合围栏补闭合，让代码块按代码样式渲染而不是普通段落
  const fences = (last.match(/^\s*```/gm) ?? []).length
  return fences % 2 === 1 ? `${last}\n\`\`\`` : last
}

const Block = memo(function Block({ text }: { text: string }) {
  return (
    <ReactMarkdown remarkPlugins={remarkPlugins} rehypePlugins={rehypePlugins}>
      {text}
    </ReactMarkdown>
  )
})

type Props = { content: string; streaming?: boolean }

export default function MarkdownBlocks({ content, streaming }: Props) {
  if (!content) return null
  const blocks = splitBlocks(content)
  return (
    <>
      {blocks.map((b, i) => {
        const isLast = i === blocks.length - 1
        const text = isLast && streaming ? normalize(b) : b
        return <Block key={i} text={text} />
      })}
    </>
  )
}
