/** 相同候选语料交给各 Platform；接受性与诊断期望由各字段契约独立决定。 */
export const agentReferenceCases = [
  { id: 'file', reference: './agents/reviewer.md', paths: ['agents/reviewer.md'] },
  { id: 'directory', reference: './agents/', paths: ['agents/reviewer.md'] },
  { id: 'glob', reference: './agents/*.md', paths: ['agents/reviewer.md'] },
  { id: 'empty-glob', reference: './agents/*.md', paths: ['agents/README.txt'] },
  { id: 'missing-file', reference: './agents/reviewer.md', paths: ['agents/other.md'] },
  { id: 'parent-after-glob', reference: './agents/*/../../outside.md', paths: ['agents/reviewer.md'] },
  { id: 'absolute', reference: '/agents/reviewer.md', paths: ['agents/reviewer.md'] },
  { id: 'drive', reference: './C:/agents/reviewer.md', paths: ['agents/reviewer.md'] },
] as const;
