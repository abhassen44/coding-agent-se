import React from 'react';
import {
    FileCode,
    FileIcon,
    FileJson,
    FileText,
    Image as ImageIcon,
} from 'lucide-react';

/**
 * Shared workspace file-type icon mapper using Zero-White Dark palette tokens.
 */
export function getWorkspaceFileIcon(
    filename: string,
    className: string = 'h-4 w-4 shrink-0'
): React.ReactElement {
    const ext = filename.split('.').pop()?.toLowerCase();

    switch (ext) {
        case 'js':
        case 'ts':
        case 'jsx':
        case 'tsx':
        case 'py':
        case 'html':
        case 'css':
        case 'java':
        case 'cpp':
        case 'c':
        case 'go':
        case 'rs':
        case 'sh':
        case 'rb':
        case 'php':
            return <FileCode className={`${className} text-[#34D399]`} />;
        case 'json':
            return <FileJson className={`${className} text-[#F59E0B]`} />;
        case 'png':
        case 'jpg':
        case 'jpeg':
        case 'svg':
        case 'gif':
        case 'webp':
            return <ImageIcon className={`${className} text-[#93C5FD]`} />;
        case 'md':
        case 'txt':
        case 'log':
            return <FileText className={`${className} text-[#9BA3BC]`} />;
        default:
            return <FileIcon className={`${className} text-[#666F8D]`} />;
    }
}
