import { beforeEach, describe, expect, it } from 'vitest';
import {
    clearRecordedOpenFiles,
    getRecordedOpenFiles,
    isFileRecordedOpen,
    normalizeWorkspaceFilePath,
    setRecordedOpenFiles,
} from './workspaceTabs';

describe('workspaceTabs helper', () => {
    beforeEach(() => {
        window.localStorage.clear();
    });

    it('normalizes leading slashes, dot-slash prefixes, and backslashes', () => {
        expect(normalizeWorkspaceFilePath('./script.js')).toBe('script.js');
        expect(normalizeWorkspaceFilePath('/src\\app\\page.tsx')).toBe('src/app/page.tsx');
    });

    it('persists, deduplicates, checks, and clears open file records per workspace', () => {
        setRecordedOpenFiles(24, ['script.js', './script.js', 'src\\index.html']);

        expect(getRecordedOpenFiles(24)).toEqual(['script.js', 'src/index.html']);
        expect(isFileRecordedOpen(24, 'script.js')).toBe(true);
        expect(isFileRecordedOpen(24, './src/index.html')).toBe(true);
        expect(isFileRecordedOpen(24, 'README.md')).toBe(false);

        clearRecordedOpenFiles(24);
        expect(getRecordedOpenFiles(24)).toEqual([]);
        expect(isFileRecordedOpen(24, 'script.js')).toBe(false);
    });
});
