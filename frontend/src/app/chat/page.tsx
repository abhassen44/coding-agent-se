import { Suspense } from "react";
import ChatInterface from "@/components/chat/ChatInterface";

export default function ChatPage() {
    return (
        <div className="h-[calc(100vh-3.5rem)] bg-[#07080D] text-[#EEF1FA]">
            <Suspense
                fallback={
                    <div className="flex h-full items-center justify-center font-mono text-xs uppercase tracking-[0.14em] text-[#9BA3BC]">
                        LOADING CHAT WORKSPACE...
                    </div>
                }
            >
                <ChatInterface />
            </Suspense>
        </div>
    );
}
