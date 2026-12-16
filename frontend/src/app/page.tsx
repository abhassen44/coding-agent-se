import Link from "next/link";
import {
    BrandMark,
    CommandTerminal,
    GridRailContainer,
    MonoBadge,
    SharpButton,
    SpectralDivider,
    TabFeatureSwitcher,
} from "@/components/ui";

const BENTO_MODULES = [
    {
        num: "01",
        badge: "STREAMING SSE",
        codeTop: "event: token_stream",
        codeBottom: 'data: {"diff": "+async with lock:"}',
        codeAccent: "text-[#9BA3BC]",
        title: "Conversational Coding",
        description: "Low-latency token streaming grounded in live repository state.",
        href: "/chat",
        linkText: "Open Chat Studio ->",
    },
    {
        num: "02",
        badge: "AST + VECTOR RAG",
        codeTop: 'index.query("auth_middleware")',
        codeBottom: "hits: 18 symbols · 0.04s",
        codeAccent: "text-[#9BA3BC]",
        title: "Repository Context",
        description: "Hybrid pgvector + AST symbol retrieval across full codebases.",
        href: "/repository",
        linkText: "Explore Vector Index ->",
    },
    {
        num: "03",
        badge: "SANDBOX RUNNER",
        codeTop: "pytest tests/test_pool.py",
        codeBottom: "42 passed · exit code 0",
        codeAccent: "text-[#34D399]",
        title: "Execution + Diagnosis",
        description: "Deterministic multi-language sandboxes with automated trace diagnosis.",
        href: "/execute",
        linkText: "Open Sandbox Runner ->",
    },
    {
        num: "04",
        badge: "DOCKER IDE",
        codeTop: "container: ica-exec-9f2a",
        codeBottom: "status: workspace ready",
        codeAccent: "text-[#34D399]",
        title: "Workspace Agent",
        description: "Autonomous file-edit, terminal, and live preview loops in isolated containers.",
        href: "/workspace",
        linkText: "Launch Workspace IDE ->",
    },
];

const WORKFLOW_STEPS = [
    {
        num: "01",
        title: "Search the repo",
        description: "Query symbols, call graphs, and cross-file dependencies in milliseconds via pgvector.",
    },
    {
        num: "02",
        title: "Validate in Docker sandbox",
        description: "Execute deterministic test suites inside isolated rootless containers with zero side effects.",
    },
    {
        num: "03",
        title: "Iterate in Workspace IDE",
        description: "Inspect streaming diffs, live preview ports, and terminal output inside one split pane.",
    },
];

export default function Home() {
    return (
        <div className="min-h-screen bg-[#07080D] text-[#EEF1FA]">
            {/* Band 1: Obsidian Perspective Corridor Hero */}
            <section id="platform" className="obsidian-corridor w-full overflow-hidden">
                <div className="relative z-10 mx-auto max-w-[1280px] border-x border-[#1F2233] px-6 py-16 lg:py-24">
                    <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
                        {/* Left Column (50%) */}
                        <div className="space-y-6 lg:col-span-6">
                            <div className="inline-block font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-[#34D399]">
                                THE ORCHESTRATOR FOR CODEBASES
                            </div>

                            <h1 className="font-display text-[38px] font-normal leading-[1.06] tracking-[-0.03em] text-[#EEF1FA] sm:text-[46px] lg:text-[52px]">
                                Code intelligence and
                                <br />
                                sandboxed execution.
                            </h1>

                            <p className="max-w-md font-sans text-base leading-relaxed text-[#9BA3BC]">
                                ICA indexes your entire repository graph, synthesizes AST-aware patches,
                                and executes deterministic verification inside isolated Docker sandboxes.
                            </p>

                            <div className="space-y-4 pt-2">
                                <div className="flex flex-wrap items-center gap-3">
                                    <SharpButton href="/chat" variant="primary" size="lg" radius="ctrl">
                                        Launch Chat -&gt;
                                    </SharpButton>
                                    <SharpButton href="/repository" variant="secondary" size="lg" radius="sharp">
                                        Browse Repositories
                                    </SharpButton>
                                </div>

                                <div className="flex flex-wrap items-center gap-5 font-mono text-[11px] uppercase tracking-wider text-[#9BA3BC]">
                                    <Link href="/execute" className="transition-colors hover:text-[#34D399]">
                                        Execution
                                    </Link>
                                    <span className="text-[#323663]" aria-hidden="true">/</span>
                                    <Link href="/workspace" className="transition-colors hover:text-[#34D399]">
                                        Workspace
                                    </Link>
                                    <span className="text-[#323663]" aria-hidden="true">/</span>
                                    <Link href="/upload" className="transition-colors hover:text-[#34D399]">
                                        Upload Docs
                                    </Link>
                                </div>
                            </div>
                        </div>

                        {/* Right Column (50%): Coding-Agent-First CommandTerminal */}
                        <div className="lg:col-span-6">
                            <CommandTerminal />
                        </div>
                    </div>
                </div>
            </section>

            {/* Spectral Gradient Transition + 1-Bit Halftone Band */}
            <SpectralDivider withHalftone />

            {/* Band 2: Elevated Midnight Slate Spotlight */}
            <GridRailContainer
                surface="spotlight"
                railColor="indigo"
                className="scroll-mt-14"
                innerClassName="px-6 py-20 lg:py-24"
            >
                <div id="architecture" className="mb-12">
                    <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#93C5FD]">
                        CONTEXT ARCHITECTURE
                    </span>
                    <h2 className="mt-2 font-display text-3xl font-normal leading-[1.08] tracking-tight lg:text-[44px]">
                        <span className="text-[#EEF1FA]">One context layer</span>{" "}
                        <span className="text-[#9BA3BC]">across your codebase</span>
                    </h2>
                </div>

                <TabFeatureSwitcher />
            </GridRailContainer>

            {/* Spectral Gradient Transition + 1-Bit Halftone Band */}
            <SpectralDivider withHalftone />

            {/* Band 3: Midnight Indigo Starfield — 4-Capability Hairline Bento Grid */}
            <GridRailContainer surface="band" innerClassName="px-6 pt-20 pb-16 lg:pt-24 lg:pb-20">
                <div id="benchmarks" className="mb-12">
                    <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#34D399]">
                        PRODUCTION MODULES
                    </span>
                    <h2 className="mt-2 font-display text-3xl font-normal tracking-tight text-[#EEF1FA] lg:text-4xl">
                        Built for production engineering loops
                    </h2>
                </div>

                <div className="grid grid-cols-1 divide-y divide-[#2E2F5E] border border-[#2E2F5E] md:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-y-0">
                    {BENTO_MODULES.map((mod) => (
                        <article
                            key={mod.num}
                            className="flex flex-col justify-between bg-[#141538]/85"
                        >
                            <div className="space-y-4 p-6">
                                <div className="flex items-center justify-between gap-2">
                                    <MonoBadge variant="emerald">{mod.badge}</MonoBadge>
                                    <span className="font-mono text-[11px] text-[#9BA3BC]">{mod.num}</span>
                                </div>

                                <div className="border border-[#2E2F5E] bg-[#07080D] p-4 font-mono text-xs">
                                    <div className="truncate text-[#93C5FD]">{mod.codeTop}</div>
                                    <div className={`mt-1 truncate ${mod.codeAccent}`}>{mod.codeBottom}</div>
                                </div>
                            </div>

                            <div className="flex flex-1 flex-col justify-between border-t border-[#2E2F5E] bg-[#07080D] p-6">
                                <div>
                                    <h3 className="font-display text-xl font-medium text-[#EEF1FA]">
                                        {mod.title}
                                    </h3>
                                    <p className="mt-2 font-sans text-sm leading-relaxed text-[#9BA3BC]">
                                        {mod.description}
                                    </p>
                                </div>

                                <Link
                                    href={mod.href}
                                    className="mt-5 inline-block font-mono text-xs text-[#34D399] hover:underline"
                                >
                                    {mod.linkText}
                                </Link>
                            </div>
                        </article>
                    ))}
                </div>
            </GridRailContainer>

            {/* Band 4: Elevated Cool-Slate Workflow Proof Inset */}
            <GridRailContainer surface="band" innerClassName="px-6 pb-20 lg:pb-24">
                <div
                    id="docs"
                    className="border border-[#353C6B] bg-[#1E223D] p-8 text-[#EEF1FA] lg:p-12"
                >
                    <div className="flex flex-col justify-between gap-6 border-b border-[#323663] pb-8 sm:flex-row sm:items-center">
                        <div className="space-y-2">
                            <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#93C5FD]">
                                ENGINEERING WORKFLOW
                            </span>
                            <h2 className="font-display text-2xl font-medium tracking-tight text-[#EEF1FA] lg:text-3xl">
                                From repository indexing to verified pull request
                            </h2>
                        </div>

                        <SharpButton href="/upload" variant="primary" size="lg" radius="ctrl">
                            Upload Repository -&gt;
                        </SharpButton>
                    </div>

                    <div className="mt-8 grid grid-cols-1 divide-y divide-[#323663] border border-[#323663] bg-[#232744] md:grid-cols-3 md:divide-x md:divide-y-0">
                        {WORKFLOW_STEPS.map((step) => (
                            <div key={step.num} className="p-6">
                                <div className="font-mono text-xs font-bold text-[#93C5FD]">
                                    {step.num}
                                </div>
                                <h3 className="mt-2 font-display text-lg font-medium text-[#EEF1FA]">
                                    {step.title}
                                </h3>
                                <p className="mt-1.5 font-sans text-sm leading-relaxed text-[#9BA3BC]">
                                    {step.description}
                                </p>
                            </div>
                        ))}
                    </div>
                </div>
            </GridRailContainer>

            {/* Band 5: Architectural Obsidian Footer */}
            <GridRailContainer
                as="footer"
                surface="obsidian"
                className="border-t border-[#1F2233]"
                innerClassName="px-6 py-12"
            >
                <div className="grid grid-cols-1 gap-8 md:grid-cols-4">
                    <div className="space-y-3">
                        <BrandMark label="ICA" />
                        <p className="font-sans text-sm text-[#9BA3BC]">
                            Intelligent Coding Agent. Semantic repository RAG, isolated execution, and split-pane IDE workflows.
                        </p>
                    </div>

                    <div className="space-y-2.5 text-sm">
                        <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#EEF1FA]">
                            Modules
                        </div>
                        <ul className="space-y-2 text-[#9BA3BC]">
                            <li>
                                <Link href="/chat" className="transition-colors hover:text-[#EEF1FA]">
                                    RAG Code Chat
                                </Link>
                            </li>
                            <li>
                                <Link href="/repository" className="transition-colors hover:text-[#EEF1FA]">
                                    Repository Explorer
                                </Link>
                            </li>
                            <li>
                                <Link href="/execute" className="transition-colors hover:text-[#EEF1FA]">
                                    Execution Sandbox
                                </Link>
                            </li>
                            <li>
                                <Link href="/workspace" className="transition-colors hover:text-[#EEF1FA]">
                                    Workspace IDE
                                </Link>
                            </li>
                        </ul>
                    </div>

                    <div className="space-y-2.5 text-sm">
                        <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#EEF1FA]">
                            Platform
                        </div>
                        <ul className="space-y-2 text-[#9BA3BC]">
                            <li>
                                <Link href="/upload" className="transition-colors hover:text-[#EEF1FA]">
                                    Index Repository
                                </Link>
                            </li>
                            <li>
                                <Link href="/dashboard" className="transition-colors hover:text-[#EEF1FA]">
                                    Command Hub
                                </Link>
                            </li>
                            <li>
                                <Link href="/login" className="transition-colors hover:text-[#EEF1FA]">
                                    Sign In
                                </Link>
                            </li>
                            <li>
                                <Link href="/register" className="transition-colors hover:text-[#EEF1FA]">
                                    Create Account
                                </Link>
                            </li>
                        </ul>
                    </div>

                    <div className="space-y-2.5 text-sm">
                        <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#EEF1FA]">
                            Security &amp; Runtime
                        </div>
                        <div className="space-y-2 font-mono text-xs text-[#9BA3BC]">
                            <div className="flex items-center gap-2">
                                <span className="h-1.5 w-1.5 bg-[#2EFF7B]" aria-hidden="true" />
                                <span>ROOTLESS DOCKER SANDBOX</span>
                            </div>
                            <div className="flex items-center gap-2">
                                <span className="h-1.5 w-1.5 bg-[#6366F1]" aria-hidden="true" />
                                <span>PGVECTOR AST INDEXING</span>
                            </div>
                            <div className="flex items-center gap-2">
                                <span className="h-1.5 w-1.5 bg-[#34D399]" aria-hidden="true" />
                                <span>RS256 TOKEN VERSIONING</span>
                            </div>
                        </div>
                    </div>
                </div>
            </GridRailContainer>
        </div>
    );
}
