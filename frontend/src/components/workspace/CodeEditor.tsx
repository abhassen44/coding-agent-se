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
            rules: [{ token: "", background: "090802" }],
            colors: {
                "editor.background": "#090802",
                "editor.foreground": "#F5F5F5",
                "editor.lineHighlightBackground": "#141414",
                "editor.selectionBackground": "#C2EAE026",
                "editor.selectionHighlightBackground": "#C2EAE018",
                "editor.wordHighlightBackground": "#C2EAE01A",
                "editorCursor.foreground": "#C2EAE0",
                "editorLineNumber.foreground": "#4D4D4A",
                "editorLineNumber.activeForeground": "#C2EAE0",
                "editorIndentGuide.background": "#FFFFFF0F",
                "editorIndentGuide.activeBackground": "#C2EAE044",
                "editorBracketMatch.background": "#2CE8901A",
                "editorBracketMatch.border": "#2CE89066",
                "editorBracketHighlight.foreground1": "#C2EAE0",
                "editorBracketHighlight.foreground2": "#F2F0EA",
                "editorBracketHighlight.foreground3": "#2CE890",
                "editorBracketHighlight.foreground4": "#E8CB2C",
                "editorSuggestWidget.background": "#0E0E0F",
                "editorSuggestWidget.border": "#FFFFFF1E",
                "editorSuggestWidget.selectedBackground": "#1A1A1A",
                "scrollbarSlider.background": "#FFFFFF1A",
                "scrollbarSlider.hoverBackground": "#C2EAE044",
                "scrollbarSlider.activeBackground": "#C2EAE077",
                "editorOverviewRuler.border": "#FFFFFF14",
                "editorGutter.background": "#090802",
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
        <div className="h-full w-full bg-[#090802]">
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
                    fontFamily: "'Geist Mono', 'JetBrains Mono', 'Fira Code', 'Consolas', monospace",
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
                    <div className="flex h-full w-full items-center justify-center bg-[#090802] font-mono text-xs text-[#F5F5F5]/45">
                        Loading Editor...
                    </div>
                }
            />
        </div>
    );
};
