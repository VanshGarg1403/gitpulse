import type { ReactNode } from 'react';
import { cleanMarkdownHtml } from '../utils/markdown';

interface MarkdownBodyProps {
  text: string;
  className?: string;
}

function isSafeUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Pure-React inline formatter (no dangerouslySetInnerHTML, zero XSS surface).
 * Supports inline `code`, **bold**, *italic*, [links](url), and bare https:// URLs.
 */
function renderInline(line: string, keyPrefix: string): ReactNode[] {
  const tokenRe =
    /(`[^`]+`)|(\[[^\]]+\]\(https?:\/\/[^\s)]+\))|(\*\*[^*]+\*\*)|(\*[^*\n]+\*)|(https?:\/\/[^\s<>()]+)/g;
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = tokenRe.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(line.slice(lastIndex, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${idx++}`;

    if (match[1]) {
      nodes.push(
        <code
          key={key}
          className="rounded bg-surface-elevated px-1 py-0.5 font-mono text-[0.88em] text-fg"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (match[2]) {
      const m = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
      if (m && isSafeUrl(m[2])) {
        nodes.push(
          <a
            key={key}
            href={m[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent underline decoration-accent/40 underline-offset-2 hover:decoration-accent break-all"
          >
            {m[1]}
          </a>
        );
      } else {
        nodes.push(token);
      }
    } else if (match[3]) {
      nodes.push(
        <strong key={key} className="font-semibold text-fg">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (match[4]) {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
    } else if (match[5] && isSafeUrl(token)) {
      nodes.push(
        <a
          key={key}
          href={token}
          target="_blank"
          rel="noopener noreferrer"
          className="text-accent underline decoration-accent/40 underline-offset-2 hover:decoration-accent break-all"
        >
          {token}
        </a>
      );
    } else {
      nodes.push(token);
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < line.length) {
    nodes.push(line.slice(lastIndex));
  }
  return nodes;
}

/**
 * Lightweight, XSS-safe Markdown renderer built purely with React elements.
 * Supports fenced code blocks, headings, blockquotes, task/bullet/ordered lists, and paragraphs.
 */
export function MarkdownBody({ text, className = '' }: MarkdownBodyProps) {
  const cleaned = cleanMarkdownHtml(text);
  if (!cleaned) {
    return null;
  }
  const lines = cleaned.split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    if (line.trimStart().startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trimStart().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing ```
      blocks.push(
        <pre
          key={`code-${i}`}
          className="overflow-x-auto rounded-lg border border-border-subtle bg-surface p-2.5 font-mono text-[11px] leading-relaxed text-fg"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    // Blank line
    if (line.trim() === '') {
      i++;
      continue;
    }

    // Heading (# .. ######)
    const headingMatch = line.match(/^(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const cls =
        level === 1
          ? 'text-sm font-bold text-fg'
          : level === 2
            ? 'text-[13px] font-semibold text-fg'
            : 'text-xs font-semibold text-fg';
      blocks.push(
        <h4 key={`h-${i}`} className={cls}>
          {renderInline(headingMatch[2], `h-${i}`)}
        </h4>
      );
      i++;
      continue;
    }

    // Blockquote
    if (line.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].startsWith('>')) {
        quoteLines.push(lines[i].replace(/^>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote
          key={`q-${i}`}
          className="border-l-2 border-accent/40 pl-3 text-fg-muted italic"
        >
          {quoteLines.map((ql, idx) => (
            <p key={idx}>{renderInline(ql, `q-${i}-${idx}`)}</p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Unordered / task list
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="list-disc space-y-1 pl-4">
          {items.map((item, idx) => {
            const task = item.match(/^\[([ xX])\]\s+(.*)$/);
            if (task) {
              const checked = task[1].toLowerCase() === 'x';
              return (
                <li key={idx} className="list-none -ml-4 flex items-start gap-2">
                  <input
                    type="checkbox"
                    checked={checked}
                    readOnly
                    className="mt-1 h-3 w-3 rounded accent-accent"
                  />
                  <span>{renderInline(task[2], `ul-${i}-${idx}`)}</span>
                </li>
              );
            }
            return <li key={idx}>{renderInline(item, `ul-${i}-${idx}`)}</li>;
          })}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i++;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="list-decimal space-y-1 pl-4">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, `ol-${i}-${idx}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph (gather contiguous non-special lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trimStart().startsWith('```') &&
      !/^(#{1,6})\s+/.test(lines[i]) &&
      !lines[i].startsWith('>') &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    blocks.push(
      <p key={`p-${i}`} className="whitespace-pre-wrap break-words">
        {paraLines.map((pl, idx) => (
          <span key={idx}>
            {idx > 0 && '\n'}
            {renderInline(pl, `p-${i}-${idx}`)}
          </span>
        ))}
      </p>
    );
  }

  return <div className={`space-y-2.5 leading-relaxed ${className}`}>{blocks}</div>;
}
