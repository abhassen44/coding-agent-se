const WORKSPACE_TABS_KEY_PREFIX = 'ica_ws_open_files_';

/**
 * Normalize a workspace-relative file path for consistent tab deduplication.
 */
export function normalizeWorkspaceFilePath(path: string): string {
    return path
        .replace(/\\/g, '/')
        .replace(/^\/+/, '')
        .replace(/^\.\//, '')
        .trim();
}

/**
 * Read persisted open editor tab paths for a given workspace ID.
 */
export function getRecordedOpenFiles(workspaceId: number): string[] {
    if (typeof window === 'undefined' || !Number.isFinite(workspaceId)) return [];
    try {
        const raw = window.localStorage.getItem(`${WORKSPACE_TABS_KEY_PREFIX}${workspaceId}`);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed
            .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
            .map(normalizeWorkspaceFilePath);
    } catch {
        return [];
    }
}

/**
 * Persist deduplicated open editor tab paths for a given workspace ID.
 */
export function setRecordedOpenFiles(workspaceId: number, paths: string[]): void {
    if (typeof window === 'undefined' || !Number.isFinite(workspaceId)) return;
    try {
        const seen = new Set<string>();
        const unique: string[] = [];
        for (const p of paths) {
            const norm = normalizeWorkspaceFilePath(p);
            if (norm && !seen.has(norm)) {
                seen.add(norm);
                unique.push(norm);
            }
        }
        window.localStorage.setItem(
            `${WORKSPACE_TABS_KEY_PREFIX}${workspaceId}`,
            JSON.stringify(unique)
        );
    } catch {
        // Ignore storage quota or private-mode errors cleanly.
    }
}

/**
 * Clear recorded open tabs when a workspace stops or is destroyed.
 */
export function clearRecordedOpenFiles(workspaceId: number): void {
    if (typeof window === 'undefined' || !Number.isFinite(workspaceId)) return;
    try {
        window.localStorage.removeItem(`${WORKSPACE_TABS_KEY_PREFIX}${workspaceId}`);
    } catch {
        // Ignore storage errors cleanly.
    }
}

/**
 * Return true if the target path is already recorded as open in the workspace.
 */
export function isFileRecordedOpen(workspaceId: number, filePath: string): boolean {
    const target = normalizeWorkspaceFilePath(filePath);
    if (!target) return false;
    return getRecordedOpenFiles(workspaceId).includes(target);
}
