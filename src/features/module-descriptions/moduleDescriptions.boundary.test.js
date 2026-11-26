import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// Architecture guard (there is no ESLint): the feature depends only on shared code,
// and the rest of the app reaches it only through its index.js.
const SRC = path.resolve(import.meta.dirname, '..', '..');
const FEATURE = path.join(SRC, 'features', 'module-descriptions');
const SOURCE_FILE = /\.(jsx?|mjs)$/;
const IMPORT = /(?:import\s[^'"]*?from\s*|import\s*\(\s*|import\s+|require\s*\(\s*)['"]([^'"]+)['"]/g;

function sourceFiles(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        if (entry.name === 'node_modules') return [];
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return sourceFiles(full);
        return SOURCE_FILE.test(entry.name) ? [full] : [];
    });
}

function importsOf(file) {
    const code = fs.readFileSync(file, 'utf8');
    return [...code.matchAll(IMPORT)].map((match) => match[1]);
}

// Absolute path for '@/...' and relative specifiers; null for packages.
function resolveSpecifier(file, specifier) {
    if (specifier.startsWith('@/')) return path.join(SRC, specifier.slice(2));
    if (specifier.startsWith('.')) return path.resolve(path.dirname(file), specifier);
    return null;
}

const isInside = (target, dir) => target === dir || target.startsWith(dir + path.sep);

describe('module-descriptions boundaries', () => {
    it('imports nothing from any feature module (only shared code and packages)', () => {
        const offenders = sourceFiles(FEATURE).flatMap((file) => importsOf(file)
            .map((specifier) => ({ file, specifier, target: resolveSpecifier(file, specifier) }))
            .filter(({ target }) => target && !isInside(target, FEATURE) && !isInside(target, path.join(SRC, 'shared')))
            .map(({ file, specifier }) => `${path.relative(SRC, file)} -> ${specifier}`));

        expect(offenders).toEqual([]);
    });

    it('is imported from outside only through its index.js', () => {
        const publicEntry = new Set([FEATURE, path.join(FEATURE, 'index'), path.join(FEATURE, 'index.js')]);
        const offenders = sourceFiles(SRC)
            .filter((file) => !isInside(file, FEATURE))
            .flatMap((file) => importsOf(file)
                .map((specifier) => ({ file, specifier, target: resolveSpecifier(file, specifier) }))
                .filter(({ target }) => target && isInside(target, FEATURE) && !publicEntry.has(target))
                .map(({ file, specifier }) => `${path.relative(SRC, file)} -> ${specifier}`));

        expect(offenders).toEqual([]);
    });

    it('is mounted by the three technical reports', () => {
        const mounts = sourceFiles(path.join(SRC, 'features', 'expediente', 'records'))
            .filter((file) => importsOf(file).includes('@/features/module-descriptions'));
        expect(mounts.map((file) => path.basename(file)).sort()).toEqual([
            'record_arc_desc.jsx', 'record_eng_desc.component.jsx', 'record_law_review.jsx',
        ]);
    });
});
