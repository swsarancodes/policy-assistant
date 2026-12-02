import { Fragment, type ReactNode } from 'react'
import { FileText } from 'lucide-react'
import type { Citation } from '../lib/api'
import { parseInline, splitLabel, type Block, type Inline } from '../lib/answer'

type CiteContext = { citations: Map<number, Citation>; onCite: (n: number) => void }

function clip(text: string, max: number) {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length > max ? `${clean.slice(0, max).trimEnd()}…` : clean
}

export function CiteChip({ n, citation, onOpen }: { n: number; citation?: Citation; onOpen: (n: number) => void }) {
  return (
    <span className="cite-wrap">
      <button
        type="button"
        className="cite"
        onClick={() => onOpen(n)}
        aria-label={citation ? `Source ${n}: ${citation.filename}${citation.page ? `, page ${citation.page}` : ''}` : `Source ${n}`}
      >
        {n}
      </button>
      {citation?.excerpt && (
        <span className="cite-pop" role="tooltip">
          <span className="cite-pop-head">
            <FileText size={12} />
            <span>{citation.filename}</span>
            {citation.source === 'attachment' ? <em>attached</em> : citation.page ? <em>p.{citation.page}</em> : null}
          </span>
          <span className="cite-pop-body">“{clip(citation.excerpt, 240)}”</span>
          <span className="cite-pop-foot">Open in sources</span>
        </span>
      )}
    </span>
  )
}

function renderInline(nodes: Inline[], ctx: CiteContext, prefix = 'i'): ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${prefix}-${index}`
    switch (node.kind) {
      case 'text':
        return <Fragment key={key}>{node.value}</Fragment>
      case 'strong':
        return <strong key={key}>{renderInline(node.children, ctx, key)}</strong>
      case 'em':
        return <em key={key}>{renderInline(node.children, ctx, key)}</em>
      case 'code':
        return <code key={key}>{node.value}</code>
      case 'figure':
        return (
          <span key={key} className="fig">
            {node.value}
          </span>
        )
      case 'link':
        return (
          <a key={key} href={node.href} target="_blank" rel="noopener noreferrer">
            {renderInline(node.children, ctx, key)}
          </a>
        )
      case 'cite':
        return (
          <span key={key} className="cite-group">
            {node.numbers.map((n) => (
              <CiteChip key={n} n={n} citation={ctx.citations.get(n)} onOpen={ctx.onCite} />
            ))}
          </span>
        )
    }
  })
}

export function InlineText({ text, ctx, figures = true }: { text: string; ctx: CiteContext; figures?: boolean }) {
  return <>{renderInline(parseInline(text, new Set(ctx.citations.keys()), figures), ctx)}</>
}

function ListBlock({ block, ctx }: { block: Extract<Block, { kind: 'list' }>; ctx: CiteContext }) {
  if (block.layout === 'steps') {
    return (
      <ol className="steps">
        {block.items.map((item, index) => {
          const labelled = splitLabel(item.text)
          return (
            <li key={index} style={{ animationDelay: `${index * 60}ms` }}>
              <span className="step-node" aria-hidden="true">
                {index + 1}
              </span>
              <div className="step-body">
                {labelled ? (
                  <>
                    <strong className="step-title">
                      <InlineText text={labelled.label} ctx={ctx} figures={false} />
                    </strong>
                    <span>
                      <InlineText text={labelled.body} ctx={ctx} />
                    </span>
                  </>
                ) : (
                  <span>
                    <InlineText text={item.text} ctx={ctx} />
                  </span>
                )}
                {item.children.length > 0 && (
                  <ul className="md-list nested">
                    {item.children.map((child, i) => (
                      <li key={i}>
                        <InlineText text={child} ctx={ctx} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </li>
          )
        })}
      </ol>
    )
  }
  if (block.layout === 'cards') {
    return (
      <div className="kv-grid">
        {block.items.map((item, index) => {
          const labelled = splitLabel(item.text)
          return (
            <div className="kv-card" key={index} style={{ animationDelay: `${index * 50}ms` }}>
              {labelled ? (
                <>
                  <span className="kv-label">
                    <InlineText text={labelled.label} ctx={ctx} figures={false} />
                  </span>
                  <p>
                    <InlineText text={labelled.body} ctx={ctx} />
                  </p>
                </>
              ) : (
                <p>
                  <InlineText text={item.text} ctx={ctx} />
                </p>
              )}
            </div>
          )
        })}
      </div>
    )
  }
  const Tag = block.ordered ? 'ol' : 'ul'
  return (
    <Tag className="md-list">
      {block.items.map((item, index) => (
        <li key={index}>
          <InlineText text={item.text} ctx={ctx} />
          {item.children.length > 0 && (
            <ul className="md-list nested">
              {item.children.map((child, i) => (
                <li key={i}>
                  <InlineText text={child} ctx={ctx} />
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </Tag>
  )
}

export function Markdown({ blocks, citations, onCite }: { blocks: Block[]; citations: Citation[]; onCite: (n: number) => void }) {
  const ctx: CiteContext = { citations: new Map(citations.map((c) => [c.number, c])), onCite }
  return (
    <div className="md">
      {blocks.map((block, index) => {
        switch (block.kind) {
          case 'heading': {
            const Tag = block.level <= 2 ? 'h3' : 'h4'
            return (
              <Tag key={index}>
                <InlineText text={block.text} ctx={ctx} figures={false} />
              </Tag>
            )
          }
          case 'paragraph':
            return (
              <p key={index} className={block.lead ? 'lead' : undefined}>
                <InlineText text={block.text} ctx={ctx} />
              </p>
            )
          case 'list':
            return <ListBlock key={index} block={block} ctx={ctx} />
          case 'table':
            return (
              <div className="md-table" key={index}>
                <table>
                  <thead>
                    <tr>
                      {block.header.map((cell, i) => (
                        <th key={i}>
                          <InlineText text={cell} ctx={ctx} figures={false} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, r) => (
                      <tr key={r}>
                        {row.map((cell, i) => (
                          <td key={i}>
                            <InlineText text={cell} ctx={ctx} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          case 'quote':
            return (
              <blockquote key={index}>
                <InlineText text={block.text} ctx={ctx} />
              </blockquote>
            )
          case 'code':
            return (
              <pre key={index}>
                <code>{block.text}</code>
              </pre>
            )
          case 'rule':
            return <hr key={index} />
        }
      })}
    </div>
  )
}
