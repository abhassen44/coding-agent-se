"use client";

import React, { useEffect, useRef } from "react";
import type { Terminal as XTerm } from "@xterm/xterm";
import type { FitAddon } from "@xterm/addon-fit";
import { apiClient } from "@/lib/api";

interface WorkspaceTerminalProps {
    workspaceId: number;
    isVisible: boolean;
}

export const WorkspaceTerminal: React.FC<WorkspaceTerminalProps> = ({ workspaceId, isVisible }) => {
    const terminalRef = useRef<HTMLDivElement>(null);
    const xtermRef = useRef<XTerm | null>(null);
    const wsRef = useRef<WebSocket | null>(null);
    const fitAddonRef = useRef<FitAddon | null>(null);
    const connectingRef = useRef(false);

    useEffect(() => {
        if (!isVisible || !terminalRef.current) return;
        if (connectingRef.current || xtermRef.current) return;

        connectingRef.current = true;
        let cancelled = false;

        const init = async () => {
            try {
                const { Terminal } = await import("@xterm/xterm");
                const { FitAddon } = await import("@xterm/addon-fit");
                await import("@xterm/xterm/css/xterm.css");

                if (cancelled || !terminalRef.current) {
                    connectingRef.current = false;
                    return;
                }

                const term = new Terminal({
                    cursorBlink: true,
                    fontFamily: "'Geist Mono', 'JetBrains Mono', 'Fira Code', 'Consolas', monospace",
                    fontSize: 14,
                    theme: {
                        background: "#090802",
                        foreground: "#F5F5F5",
                        cursor: "#C2EAE0",
                        cursorAccent: "#090802",
                        selectionBackground: "#C2EAE038",
                        black: "#090802",
                        red: "#FF4D55",
                        green: "#2CE890",
                        yellow: "#E8CB2C",
                        blue: "#C2EAE0",
                        magenta: "#D4D4D4",
                        cyan: "#C2EAE0",
                        white: "#F5F5F5",
                        brightBlack: "#6D6D69",
                        brightRed: "#FF8C91",
                        brightGreen: "#2CE890",
                        brightYellow: "#FDE68A",
                        brightBlue: "#C2EAE0",
                        brightMagenta: "#F2F0EA",
                        brightCyan: "#C2EAE0",
                        brightWhite: "#FFFFFF",
                    },
                    scrollback: 5000,
                    allowProposedApi: true,
                });

                const fitAddon = new FitAddon();
                term.loadAddon(fitAddon);
                term.open(terminalRef.current);
                window.setTimeout(() => fitAddon.fit(), 100);

                xtermRef.current = term;
                fitAddonRef.current = fitAddon;

                const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
                const wsHost = process.env.NEXT_PUBLIC_WS_URL || `${wsProtocol}//localhost:8000`;

                let ticket: string;
                try {
                    const response = await apiClient.createTerminalTicket(workspaceId);
                    ticket = response.ticket;
                } catch {
                    term.writeln("\r\nCould not authenticate the terminal session.\r\n");
                    connectingRef.current = false;
                    return;
                }

                if (cancelled) {
                    connectingRef.current = false;
                    return;
                }

                const wsUrl = `${wsHost}/api/v1/terminal/${workspaceId}?ticket=${encodeURIComponent(ticket)}`;
                const ws = new WebSocket(wsUrl);

                ws.binaryType = "arraybuffer";
                wsRef.current = ws;

                ws.onopen = () => {
                    connectingRef.current = false;
                    term.clear();
                    term.focus();
                };

                ws.onmessage = (event) => {
                    if (event.data instanceof ArrayBuffer) {
                        term.write(new Uint8Array(event.data));
                        return;
                    }
                    term.write(event.data);
                };

                ws.onclose = (event) => {
                    connectingRef.current = false;
                    if (!cancelled) {
                        term.writeln(`\r\nTerminal disconnected (${event.code})`);
                    }
                };

                ws.onerror = () => {
                    connectingRef.current = false;
                    if (!cancelled) {
                        term.writeln("\r\nWebSocket error");
                    }
                };

                term.onData((data: string) => {
                    if (ws.readyState === WebSocket.OPEN) {
                        ws.send(new TextEncoder().encode(data));
                    }
                });
            } catch {
                connectingRef.current = false;
            }
        };

        init();

        return () => {
            cancelled = true;
            connectingRef.current = false;

            if (wsRef.current) {
                wsRef.current.close();
                wsRef.current = null;
            }

            if (xtermRef.current) {
                xtermRef.current.dispose();
                xtermRef.current = null;
            }
        };
    }, [isVisible, workspaceId]);

    useEffect(() => {
        if (!isVisible || !fitAddonRef.current) return;

        const handleResize = () => {
            try {
                fitAddonRef.current?.fit();
            } catch {
                // Ignore fit errors during resize transitions.
            }
        };

        const timer = window.setTimeout(handleResize, 50);
        window.addEventListener("resize", handleResize);

        let observer: ResizeObserver | null = null;
        if (terminalRef.current) {
            observer = new ResizeObserver(() => handleResize());
            observer.observe(terminalRef.current);
        }

        return () => {
            window.clearTimeout(timer);
            window.removeEventListener("resize", handleResize);
            observer?.disconnect();
        };
    }, [isVisible]);

    return (
        <div
            ref={terminalRef}
            className="h-full w-full"
            style={{
                display: isVisible ? "block" : "none",
                padding: "4px",
                backgroundColor: "#090802",
            }}
        />
    );
};
