import { Minimatch } from 'minimatch';

// TypeDoc 0.28 calls matchOne for each alternative when pruning directories.
// minimatch 11 checks all alternatives in match(). Remove this adapter once
// TypeDoc supports minimatch 11.
Minimatch.prototype.matchOne ??= function (parts, _pattern, partial) {
  return this.match(parts.join('/'), partial);
};

export default {
  entryPoints: ['src/index.ts'],
  out: 'docs',
  projectDocuments: [
    'documents/core-concepts.md',
    'documents/architecture.md',
    'documents/advanced.md',
    'documents/best-practices.md',
  ],
  treatWarningsAsErrors: true,
};
