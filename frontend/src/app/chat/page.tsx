import { Suspense } from "react";
import ChatInterface from "@/components/chat/ChatInterface";

export default function ChatPage() {
    return (
        <div className="h-[calc(100vh-3.5rem)] bg-[#090802] text-[#F5F5F5]">
            <Suspense
                fallback={
                    <div className="flex h-full items-center justify-center font-mono text-xs uppercase tracking-[0.14em] text-[#F5F5F5]/55">
                        LOADING CHAT WORKSPACE...
                    </div>
                }
            >
                <ChatInterface />
            </Suspense>
        </div>
    );
}
