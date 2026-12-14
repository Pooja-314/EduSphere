import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { SafeMarkdown } from '../src/components/SafeMarkdown';

describe('SafeMarkdown XSS & Formatting Regression Suite', () => {
  it('renders headings, bold text, italic text, numbered lists, bullet lists, inline code, and fenced code blocks without raw markdown artifacts', () => {
    const md = `# Enterprise RAG\n\n## Key Architectural Principles\n\n1. **Authoritative Source of Truth**: PostgreSQL stores \`pgvector\` embeddings.\n2. *Access Control*: Filter by tenant and role.\n\n- Bullet item one\n- Bullet item two\n\n\`\`\`sql\nSELECT id FROM "Document" WHERE "isRevoked" = false;\n\`\`\``;
    const { container } = render(<SafeMarkdown content={md} />);

    expect(screen.getByText('Enterprise RAG').tagName).toBe('H2');
    expect(screen.getByText('Key Architectural Principles').tagName).toBe('H3');
    expect(screen.getByText('Authoritative Source of Truth').tagName).toBe('STRONG');
    expect(screen.getByText('pgvector').tagName).toBe('CODE');
    expect(screen.getByText('Access Control').tagName).toBe('EM');
    expect(screen.getByText('Bullet item one')).toBeInTheDocument();
    expect(container.querySelector('pre code')?.textContent).toContain('SELECT id FROM');
    // No raw ** markers left in visible text
    expect(container.textContent).not.toContain('**Key Architectural Principles**');
    expect(container.textContent).not.toContain('**Authoritative Source of Truth**');
  });

  it('handles malformed markdown gracefully without throwing or dropping trailing content', () => {
    const malformed = '### Unclosed **bold text and `inline code\n\n```\nunclosed code block line 1\nline 2';
    const { container } = render(<SafeMarkdown content={malformed} />);
    expect(container.textContent).toContain('Unclosed');
    expect(container.textContent).toContain('unclosed code block line 1');
    expect(container.textContent).toContain('line 2');
  });

  it('neutralizes malicious HTML and XSS payloads (<script>, <img onerror>, <iframe>)', () => {
    const xss =
      'Safe text <script>window.__xss=1;alert("xss")</script> <img src=x onerror=alert(1)> <iframe src="javascript:alert(2)"></iframe> **Bold Safe**';
    const { container } = render(<SafeMarkdown content={xss} />);

    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('iframe')).toBeNull();
    expect(container.textContent).not.toContain('window.__xss');
    expect(screen.getByText('Bold Safe').tagName).toBe('STRONG');
  });
});
