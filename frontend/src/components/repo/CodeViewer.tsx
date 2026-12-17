'use client';

import React, { useEffect, useRef } from 'react';
import Prism from 'prismjs';
import 'prismjs/themes/prism-tomorrow.css';

// Import common language syntax highlighting
import 'prismjs/components/prism-python';
import 'prismjs/components/prism-javascript';
import 'prismjs/components/prism-typescript';
import 'prismjs/components/prism-jsx';
import 'prismjs/components/prism-tsx';
import 'prismjs/components/prism-java';
import 'prismjs/components/prism-c';
import 'prismjs/components/prism-cpp';
import 'prismjs/components/prism-go';
import 'prismjs/components/prism-rust';
import 'prismjs/components/prism-ruby';
import 'prismjs/components/prism-bash';
import 'prismjs/components/prism-json';
import 'prismjs/components/prism-yaml';
import 'prismjs/components/prism-markdown';
import 'prismjs/components/prism-sql';
import 'prismjs/components/prism-css';

interface CodeViewerProps {
    code: string;
    language?: string;
    fileName?: string;
    filePath?: string;
    highlightLines?: number[];
    onLineClick?: (lineNumber: number) => void;
}

const LANGUAGE_MAP: Record<string, string> = {
    python: 'python',
    javascript: 'javascript',
    typescript: 'typescript',
    jsx: 'jsx',
    tsx: 'tsx',
    java: 'java',
    cpp: 'cpp',
    c: 'c',
    go: 'go',
    rust: 'rust',
    ruby: 'ruby',
    bash: 'bash',
    json: 'json',
    yaml: 'yaml',
    markdown: 'markdown',
    sql: 'sql',
    css: 'css',
    html: 'markup',
};

export default function CodeViewer({
    code,
    language = 'text',
    fileName,
    filePath,
    highlightLines = [],
    onLineClick,
}: CodeViewerProps) {
    const codeRef = useRef<HTMLElement>(null);

    useEffect(() => {
        if (codeRef.current) {
            Prism.highlightElement(codeRef.current);
        }
    }, [code, language]);

    const lines = code.split('\n');
    const prismLanguage = LANGUAGE_MAP[language] || 'text';

    return (
        <div className="flex h-full flex-col border border-white/[0.08] bg-[#090802] text-[#F5F5F5]">
            {fileName || filePath ? (
                <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#0B0B0B] px-4 py-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate font-mono text-xs font-semibold text-[#F5F5F5]">
                            {filePath || fileName}
                        </span>
                        {language ? (
                            <span className="rounded border border-white/[0.1] bg-[#141414] px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[#C2EAE0]">
                                {language}
                            </span>
                        ) : null}
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-[#F5F5F5]/45">
                        {lines.length} lines
                    </span>
                </div>
            ) : null}

            <div className="flex flex-1 overflow-auto">
                <div className="shrink-0 select-none border-r border-white/[0.06] bg-[#0B0B0B] py-3">
                    {lines.map((_, index) => {
                        const isHighlighted = highlightLines.includes(index + 1);
                        return (
                            <div
                                key={index}
                                onClick={() => onLineClick?.(index + 1)}
                                className={`min-w-[44px] cursor-pointer px-3 text-right font-mono text-[12px] leading-[1.6] transition-colors ${
                                    isHighlighted
                                        ? "border-r-2 border-r-[#C2EAE0] bg-[#C2EAE0]/15 text-[#C2EAE0]"
                                        : "text-[#F5F5F5]/40 hover:text-[#F5F5F5]"
                                }`}
                            >
                                {index + 1}
                            </div>
                        );
                    })}
                </div>
                <pre className="m-0 flex-1 overflow-auto px-4 py-3 font-mono text-[13px] leading-[1.6]">
                    <code
                        ref={codeRef}
                        className={`language-${prismLanguage} !bg-transparent`}
                    >
                        {code}
                    </code>
                </pre>
            </div>
        </div>
    );
}

export type { CodeViewerProps };
