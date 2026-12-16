"use client";

import React, { useCallback, useRef, useState } from "react";

interface FileUploadProps {
    onFileSelect: (files: File[]) => void;
    multiple?: boolean;
    accept?: string;
    maxSize?: number;
    disabled?: boolean;
}

const FILE_ICON_MAP: Record<string, string> = {
    py: "PY",
    js: "JS",
    ts: "TS",
    tsx: "TSX",
    jsx: "JSX",
    java: "JV",
    cpp: "C++",
    c: "C",
    go: "GO",
    rs: "RS",
    md: "MD",
    json: "{}",
};

export default function FileUpload({
    onFileSelect,
    multiple = true,
    accept = ".py,.js,.ts,.tsx,.jsx,.java,.cpp,.c,.h,.go,.rs,.rb,.php,.html,.css,.json,.md,.txt",
    maxSize = 10,
    disabled = false,
}: FileUploadProps) {
    const [isDragging, setIsDragging] = useState(false);
    const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
    const [error, setError] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const handleDragOver = useCallback((event: React.DragEvent) => {
        event.preventDefault();
        if (!disabled) setIsDragging(true);
    }, [disabled]);

    const handleDragLeave = useCallback((event: React.DragEvent) => {
        event.preventDefault();
        setIsDragging(false);
    }, []);

    const validateFiles = useCallback((files: File[]) => {
        const validFiles: File[] = [];
        const maxBytes = maxSize * 1024 * 1024;

        for (const file of files) {
            if (file.size > maxBytes) {
                setError(`${file.name} exceeds ${maxSize}MB`);
                continue;
            }
            validFiles.push(file);
        }

        return validFiles;
    }, [maxSize]);

    const handleDrop = useCallback((event: React.DragEvent) => {
        event.preventDefault();
        setIsDragging(false);
        setError(null);
        if (disabled) return;

        const files = Array.from(event.dataTransfer.files);
        const validFiles = validateFiles(files);
        if (validFiles.length > 0) {
            setSelectedFiles((current) => (multiple ? [...current, ...validFiles] : validFiles));
            onFileSelect(validFiles);
        }
    }, [disabled, multiple, onFileSelect, validateFiles]);

    const handleFileInput = (event: React.ChangeEvent<HTMLInputElement>) => {
        setError(null);
        const files = Array.from(event.target.files || []);
        const validFiles = validateFiles(files);
        if (validFiles.length > 0) {
            setSelectedFiles((current) => (multiple ? [...current, ...validFiles] : validFiles));
            onFileSelect(validFiles);
        }
    };

    const removeFile = (index: number) => {
        setSelectedFiles((current) => current.filter((_, fileIndex) => fileIndex !== index));
    };

    const getFileIcon = (fileName: string) => {
        const extension = fileName.split(".").pop()?.toLowerCase();
        return FILE_ICON_MAP[extension || ""] || "FILE";
    };

    return (
        <div className="w-full max-w-full overflow-hidden">
            <div
                onClick={() => !disabled && fileInputRef.current?.click()}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={`cursor-pointer rounded-none border border-dashed transition-colors ${
                    isDragging
                        ? "border-[#6366F1] bg-[#181C32]"
                        : disabled
                            ? "cursor-not-allowed border-[#1F2233] bg-[#0E1019]/60"
                            : "border-[#323663] bg-[#0E1019] hover:border-[#6366F1] hover:bg-[#141538]/40"
                }`}
            >
                <div className="p-8 text-center">
                    <div
                        className={`mx-auto mb-4 flex h-12 w-12 items-center justify-center border ${
                            isDragging
                                ? "border-[#6366F1] bg-[#6366F1]/15"
                                : "border-[#323663] bg-[#090B12]"
                        }`}
                    >
                        <svg
                            className={`h-6 w-6 ${isDragging ? "text-[#34D399]" : "text-[#93C5FD]"}`}
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                        >
                            <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={1.5}
                                d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
                            />
                        </svg>
                    </div>

                    <p className="mb-1 font-display text-base font-medium text-[#EEF1FA]">
                        {isDragging ? "Drop files here" : "Drag and drop files"}
                    </p>
                    <p className="text-sm text-[#9BA3BC]">
                        or <span className="font-mono text-[#34D399]">browse</span>
                    </p>

                    <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                        {["Python", "JS", "TS", "Java", "C++"].map((label) => (
                            <span
                                key={label}
                                className="border border-[#323663] bg-[#090B12] px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[#9BA3BC]"
                            >
                                {label}
                            </span>
                        ))}
                    </div>
                </div>

                <input
                    ref={fileInputRef}
                    type="file"
                    multiple={multiple}
                    accept={accept}
                    onChange={handleFileInput}
                    className="hidden"
                    disabled={disabled}
                />
            </div>

            {error ? (
                <div className="mt-3 border border-[#FF5543]/70 bg-[#FF5543]/15 px-3 py-2 font-mono text-xs text-[#FFB4A9]">
                    {error}
                </div>
            ) : null}

            {selectedFiles.length > 0 ? (
                <div className="mt-4 space-y-2">
                    <div className="flex items-center justify-between">
                        <span className="font-mono text-xs uppercase tracking-wider text-[#9BA3BC]">
                            Files ({selectedFiles.length})
                        </span>
                        <button
                            type="button"
                            onClick={() => setSelectedFiles([])}
                            className="font-mono text-xs text-[#9BA3BC] hover:text-[#FF5543]"
                        >
                            Clear
                        </button>
                    </div>

                    {selectedFiles.map((file, index) => (
                        <div
                            key={`${file.name}-${index}`}
                            className="group flex items-center gap-3 border border-[#323663] bg-[#0E1019] p-3"
                        >
                            <div className="flex h-9 w-9 items-center justify-center border border-[#323663] bg-[#090B12] font-mono text-[10px] font-semibold uppercase text-[#34D399]">
                                {getFileIcon(file.name)}
                            </div>
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-sm text-[#EEF1FA]">{file.name}</p>
                                <p className="font-mono text-xs text-[#666F8D]">{(file.size / 1024).toFixed(1)} KB</p>
                            </div>
                            <button
                                type="button"
                                onClick={() => removeFile(index)}
                                aria-label={`Remove ${file.name}`}
                                className="p-1.5 text-[#666F8D] opacity-0 transition-opacity group-hover:opacity-100 hover:text-[#FF5543]"
                            >
                                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                </svg>
                            </button>
                        </div>
                    ))}
                </div>
            ) : null}
        </div>
    );
}
