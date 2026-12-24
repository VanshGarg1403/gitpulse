const KNOWN_HTML_TAGS = [
  'a',
  'abbr',
  'b',
  'blockquote',
  'br',
  'center',
  'cite',
  'code',
  'dd',
  'del',
  'details',
  'div',
  'dl',
  'dt',
  'em',
  'figcaption',
  'figure',
  'font',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'i',
  'img',
  'ins',
  'kbd',
  'li',
  'mark',
  'ol',
  'p',
  'picture',
  'pre',
  's',
  'samp',
  'section',
  'small',
  'source',
  'span',
  'strong',
  'sub',
  'summary',
  'sup',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'tr',
  'u',
  'ul',
  'var',
  'video',
].join('|');

const KNOWN_TAG_RE = new RegExp(`</?(?:${KNOWN_HTML_TAGS})(?:\\s+(?:"[^"]*"|'[^']*'|[^>])*)?\\s*/?>`, 'gi');
const IMG_TAG_RE = /<img\b((?:"[^"]*"|'[^']*'|[^>])*)>/gi;

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#x27;/gi, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&rarr;|&#8594;|&#x2192;/gi, '→')
    .replace(/&larr;|&#8592;|&#x2190;/gi, '←')
    .replace(/&mdash;|&#8212;/gi, '—')
    .replace(/&ndash;|&#8211;/gi, '–')
    .replace(/&hellip;|&#8230;/gi, '…');
}

function extractAttr(attrs: string, name: string): string {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>` + '`' + `]+))`, 'i');
  const m = attrs.match(re);
  if (!m) return '';
  return decodeHtmlEntities(m[1] ?? m[2] ?? m[3] ?? '').trim();
}

function cleanSegment(segment: string): string {
  // Temporarily protect inline `code` spans so HTML examples inside backticks stay intact.
  const inlineCode: string[] = [];
  let s = segment.replace(/`[^`\n]+`/g, (match) => {
    const id = inlineCode.length;
    inlineCode.push(match);
    return `\u0000CODE${id}\u0000`;
  });

  // Remove HTML comments (e.g. CodeRabbit metadata comments).
  s = s.replace(/<!--[\s\S]*?-->/g, '');

  // Convert <a href="...">...</a> into Markdown links (using img alt if needed).
  s = s.replace(/<a\b((?:"[^"]*"|'[^']*'|[^>])*)>([\s\S]*?)<\/a>/gi, (_full, attrs: string, inner: string) => {
    const href = extractAttr(attrs, 'href');
    const imgAltMatch = inner.match(/<img\b((?:"[^"]*"|'[^']*'|[^>])*)>/i);
    const strippedInner = decodeHtmlEntities(inner.replace(KNOWN_TAG_RE, '').replace(/\s+/g, ' ').trim());
    const label = strippedInner || (imgAltMatch ? extractAttr(imgAltMatch[1], 'alt') : '');

    if (/^https?:\/\//i.test(href) && label) {
      return `[${label}](${href})`;
    }
    return label;
  });

  // Replace standalone <img> tags with their alt text if meaningful.
  s = s.replace(IMG_TAG_RE, (_full, attrs: string) => {
    const alt = extractAttr(attrs, 'alt');
    return alt ? alt : '';
  });

  // Convert structural/formatting tags into clean Markdown equivalents.
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<hr\s*\/?>/gi, '\n\n');
  s = s.replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_full, inner: string) => {
    const content = inner.trim();
    return content ? `\`${content}\`` : '';
  });
  s = s.replace(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/gi, (_full, inner: string) => {
    const content = inner.replace(KNOWN_TAG_RE, '').trim();
    return content ? `\n### ${content}\n` : '';
  });
  s = s.replace(/<summary\b[^>]*>([\s\S]*?)<\/summary>/gi, (_full, inner: string) => {
    const content = inner.replace(KNOWN_TAG_RE, '').trim();
    return content ? `\n**${content}**\n` : '';
  });
  s = s.replace(/<li\b[^>]*>/gi, '\n- ');
  s = s.replace(/<\/(?:p|div|dl|dt|dd|details|tr|li|ul|ol|blockquote|section|table)>/gi, '\n');

  // Strip remaining known HTML tags, including unmatched/orphan closing tags.
  s = s.replace(KNOWN_TAG_RE, '');

  // Decode remaining entities outside code spans.
  s = decodeHtmlEntities(s);

  // Restore inline code spans untouched.
  s = s.replace(/\u0000CODE(\d+)\u0000/g, (_m, idx: string) => inlineCode[Number(idx)] ?? '');

  // Clean up whitespace left behind by removed tags/comments.
  s = s
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');

  return s;
}

/**
 * Strips GitHub HTML noise (comments, <details>, <summary>, <dl>/<dd>, <picture>/<source>,
 * raw <a>/<img> tags, stray closing tags) while preserving fenced and inline code blocks.
 * Pure string transform — safe to use with React text nodes (no dangerouslySetInnerHTML).
 */
export function cleanMarkdownHtml(raw: string): string {
  const normalized = raw.replace(/\r\n/g, '\n');
  const fencedRe = /```[\s\S]*?(?:```|$)/g;
  let result = '';
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = fencedRe.exec(normalized)) !== null) {
    if (match.index > lastIndex) {
      result += cleanSegment(normalized.slice(lastIndex, match.index));
    }
    result += match[0];
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < normalized.length) {
    result += cleanSegment(normalized.slice(lastIndex));
  }

  return result.replace(/\n{3,}/g, '\n\n').trim();
}
