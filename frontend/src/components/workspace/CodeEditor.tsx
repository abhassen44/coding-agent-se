import React, { useEffect, useRef } from "react";
import Editor, { OnMount, useMonaco } from "@monaco-editor/react";
import type { editor as MonacoEditor } from "monaco-editor";

interface CodeEditorProps {
    content: string;
    language?: string;
    path?: string;
    onChange: (value: string | undefined) => void;
    onSave: () => void;
    readOnly?: boolean;
}

export const CodeEditor: React.FC<CodeEditorProps> = ({
    content,
    language = "plaintext",
    path,
    onChange,
    onSave,
    readOnly = false,
}) => {
    const monaco = useMonaco();
    const editorRef = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null);
    const onSaveRef = useRef(onSave);

    useEffect(() => {
        onSaveRef.current = onSave;
    }, [onSave]);

    useEffect(() => {
        if (!monaco) return;

        monaco.editor.defineTheme("ica-dark", {
            base: "vs-dark",
            inherit: true,
            rules: [{ token: "", background: "090B12" }],
            colors: {
                "editor.background": "#090B12",
                "editor.foreground": "#EEF1FA",
                "editor.lineHighlightBackground": "#141538",
                "editor.selectionBackground": "#6366F138",
                "editor.selectionHighlightBackground": "#6366F122",
                "editor.wordHighlightBackground": "#6366F125",
                "editorCursor.foreground": "#34D399",
                "editorLineNumber.foreground": "#4B5270",
                "editorLineNumber.activeForeground": "#93C5FD",
                "editorIndentGuide.background": "#1F2233",
                "editorIndentGuide.activeBackground": "#6366F155",
                "editorBracketMatch.background": "#34D3991A",
                "editorBracketMatch.border": "#34D39966",
                "editorBracketHighlight.foreground1": "#93C5FD",
                "editorBracketHighlight.foreground2": "#34D399",
                "editorBracketHighlight.foreground3": "#F59E0B",
                "editorBracketHighlight.foreground4": "#818CF8",
                "editorSuggestWidget.background": "#0E1019",
                "editorSuggestWidget.border": "#323663",
                "editorSuggestWidget.selectedBackground": "#181C32",
                "scrollbarSlider.background": "#32366355",
                "scrollbarSlider.hoverBackground": "#6366F155",
                "scrollbarSlider.activeBackground": "#6366F188",
                "editorOverviewRuler.border": "#1F2233",
                "editorGutter.background": "#090B12",
            },
        });
        monaco.editor.setTheme("ica-dark");
    }, [monaco]);

    const handleEditorDidMount: OnMount = (editor, monacoInstance) => {
        editorRef.current = editor;
        editor.addCommand(monacoInstance.KeyMod.CtrlCmd | monacoInstance.KeyCode.KeyS, () => {
            onSaveRef.current();
        });
    };

    const resolvedLanguage = (() => {
        if (!path) return language;
        const extension = path.split(".").pop()?.toLowerCase();
        const languageMap: Record<string, string> = {
            js: "javascript",
            ts: "typescript",
            jsx: "javascript",
            tsx: "typescript",
            py: "python",
            json: "json",
            html: "html",
            css: "css",
            md: "markdown",
            go: "go",
            rs: "rust",
            java: "java",
            cpp: "cpp",
            c: "c",
            sh: "shell",
            yaml: "yaml",
            yml: "yaml",
        };
        return languageMap[extension || ""] || language;
    })();

    return (
        <div className="h-full w-full bg-[#090B12]">
            <Editor
                height="100%"
                language={resolvedLanguage}
                value={content}
                theme="ica-dark"
                path={path}
                onChange={onChange}
                onMount={handleEditorDidMount}
                options={{
                    minimap: { enabled: false },
                    fontSize: 14,
                    fontFamily: "'JetBrains Mono', 'Fira Code', 'Consolas', monospace",
                    fontLigatures: true,
                    wordWrap: "on",
                    padding: { top: 16, bottom: 16 },
                    scrollBeyondLastLine: false,
                    smoothScrolling: true,
                    cursorBlinking: "smooth",
                    cursorSmoothCaretAnimation: "on",
                    formatOnPaste: true,
                    readOnly,
                    suggestSelection: "first",
                    bracketPairColorization: { enabled: true, independentColorPoolPerBracketType: true },
                    guides: { bracketPairs: true, indentation: true, highlightActiveIndentation: true },
                    renderLineHighlightOnlyWhenFocus: false,
                    "semanticHighlighting.enabled": true,
                }}
                loading={
                    <div className="flex h-full w-full items-center justify-center bg-[#090B12] font-mono text-xs text-[#666F8D]">
                        Loading Editor...
                    </div>
                }
            />
        </div>
    );
};
