'use client';

import React from 'react';

/**
 * XSS-safe Markdown renderer built strictly from React elements (no dangerouslySetInnerHTML).
 * Supports: headings (# / ## / ###), paragraphs, **bold**, *italic*, `inline code`,
 * fenced ```code blocks```, numbered lists, and bullet lists.
 * Safely neutralizes raw HTML tags (<script>, <img onerror=...>, <iframe>, javascript:).
 */

function stripUnsafeHtml(raw: string): string {
  return raw
    .replace(/<\s*(script|iframe|object|embed|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*\/?\s*(script|iframe|object|embed|img|svg|link|meta)[^>]*>/gi, '');
}

function renderInline(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Tokenize inline `code`, **bold**, and *italic*
  const tokenRegex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\n]+\*)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code key={`ic-${key++}`} className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[0.85em] text-navy-900">
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={`b-${key++}`} className="font-semibold text-navy-900">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={`em-${key++}`} className="italic text-slate-700">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIdx = match.index + token.length;
  }

  if (lastIdx < text.length) {
    nodes.push(text.slice(lastIdx));
  }
  return nodes;
}

export function SafeMarkdown({ content, className = '' }: { content: string; className?: string }) {
  const safeText = stripUnsafeHtml(content || '').replace(/\r\n/g, '\n');
  const lines = safeText.split('\n');
  const blocks: React.ReactNode[] = [];

  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block ```
    if (line.trim().startsWith('```')) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1; // skip closing ```
      blocks.push(
        <pre
          key={`pre-${blockKey++}`}
          className="my-2 overflow-x-auto rounded-lg bg-navy-900 p-3 text-xs font-mono text-slate-100"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    // Blank line
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Headings
    const h3 = line.match(/^###\s+(.+)/);
    if (h3) {
      blocks.push(
        <h4 key={`h3-${blockKey++}`} className="mt-3 mb-1 text-sm font-bold text-navy-900">
          {renderInline(h3[1])}
        </h4>
      );
      i += 1;
      continue;
    }
    const h2 = line.match(/^##\s+(.+)/);
    if (h2) {
      blocks.push(
        <h3 key={`h2-${blockKey++}`} className="mt-3 mb-1 text-base font-bold text-navy-900">
          {renderInline(h2[1])}
        </h3>
      );
      i += 1;
      continue;
    }
    const h1 = line.match(/^#\s+(.+)/);
    if (h1) {
      blocks.push(
        <h2 key={`h1-${blockKey++}`} className="mt-2 mb-1.5 text-lg font-bold text-navy-900">
          {renderInline(h1[1])}
        </h2>
      );
      i += 1;
      continue;
    }

    // Numbered list
    if (/^\d+\.\s+/.test(line.trim())) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${blockKey++}`} className="my-2 list-decimal pl-5 space-y-1 text-sm text-slate-800">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Bullet list
    if (/^[-*•]\s+/.test(line.trim())) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${blockKey++}`} className="my-2 list-disc pl-5 space-y-1 text-sm text-slate-800">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Paragraph (group consecutive plain lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('```') &&
      !/^#{1,3}\s+/.test(lines[i]) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !/^[-*•]\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push(
      <p key={`p-${blockKey++}`} className="my-1.5 text-sm leading-relaxed text-slate-800">
        {renderInline(paraLines.join(' '))}
      </p>
    );
  }

  return <div className={`space-y-1 ${className}`}>{blocks}</div>;
}
