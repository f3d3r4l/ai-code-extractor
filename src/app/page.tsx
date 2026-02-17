"use client";

import { useState, useRef, useCallback } from "react";
import {
  Settings,
  Play,
  CheckCircle,
  AlertCircle,
  FileText,
  ChevronDown,
  ChevronRight,
  Key,
  User,
  Server,
  Upload,
  Sparkles,
  Send,
  ListChecks,
  Loader2,
  Eye,
  EyeOff,
  Trash2,
  RotateCcw,
  CheckCheck,
  ExternalLink,
} from "lucide-react";
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";

function cn(...inputs: any[]) {
  return twMerge(clsx(inputs));
}

// ---------- Types ----------

interface AcceptanceCriteriaScenario {
  name: string;
  given: string;
  when: string;
  then: string;
}

interface TicketDetail {
  title: string;
  feature: string;
  userStory: string;
  acceptanceCriteria: {
    background: string;
    scenarios: AcceptanceCriteriaScenario[];
  };
  technicalDetails: string[];
  qaNotes: string[];
  labels: string[];
  priority: string;
}

interface TicketItem {
  title: string;
  status: "idle" | "generating" | "done" | "error";
  detail?: TicketDetail;
  error?: string;
  jiraStatus?: "idle" | "creating" | "created" | "failed";
  jiraKey?: string;
  jiraError?: string;
  expanded: boolean;
  selected: boolean;
}

type AppStep = "upload" | "tickets";

// ---------- Component ----------

export default function Home() {
  // Config
  const [config, setConfig] = useState({
    geminiApiKey: "",
    jiraUrl: "",
    jiraEmail: "",
    jiraToken: "",
    jiraProject: "",
    jiraIssueType: "Task",
    temperature: 0.4,
  });
  const [showConfig, setShowConfig] = useState(true);

  // BRD State
  const [brdContent, setBrdContent] = useState("");
  const [brdFileName, setBrdFileName] = useState("");
  const [analyzingBrd, setAnalyzingBrd] = useState(false);

  // Tickets State
  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const [generatingAll, setGeneratingAll] = useState(false);
  const [step, setStep] = useState<AppStep>("upload");

  // Refs
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ---------- BRD Upload ----------

  const handleFileUpload = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      setBrdFileName(file.name);

      const text = await file.text();
      setBrdContent(text);
    },
    [],
  );

  const handleDrop = useCallback(async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const file = e.dataTransfer.files?.[0];
    if (!file) return;

    setBrdFileName(file.name);
    const text = await file.text();
    setBrdContent(text);
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  // ---------- Step 1: Analyze BRD ----------

  const analyzeBrd = async () => {
    if (!brdContent.trim() || !config.geminiApiKey) return;
    setAnalyzingBrd(true);

    try {
      const res = await fetch("/api/analyze-brd", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apiKey: config.geminiApiKey,
          brdContent: brdContent,
          temperature: config.temperature,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to analyze BRD");

      const ticketItems: TicketItem[] = data.tickets.map((title: string) => ({
        title,
        status: "idle",
        expanded: false,
        selected: true,
      }));

      setTickets(ticketItems);
      setStep("tickets");
    } catch (err: any) {
      alert(`Error analyzing BRD: ${err.message}`);
    } finally {
      setAnalyzingBrd(false);
    }
  };

  // ---------- Step 2: Generate Individual Ticket Detail ----------

  const generateTicketDetail = async (index: number) => {
    setTickets((prev) =>
      prev.map((t, i) =>
        i === index ? { ...t, status: "generating", error: undefined } : t,
      ),
    );

    try {
      const res = await fetch("/api/generate-ticket", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apiKey: config.geminiApiKey,
          title: tickets[index].title,
          brdContent: brdContent,
          temperature: config.temperature,
        }),
      });

      const data = await res.json();
      if (!res.ok)
        throw new Error(data.error || "Failed to generate ticket detail");

      setTickets((prev) =>
        prev.map((t, i) =>
          i === index
            ? { ...t, status: "done", detail: data, expanded: true }
            : t,
        ),
      );
    } catch (err: any) {
      setTickets((prev) =>
        prev.map((t, i) =>
          i === index ? { ...t, status: "error", error: err.message } : t,
        ),
      );
    }
  };

  const generateAllTicketDetails = async () => {
    setGeneratingAll(true);
    const selectedTickets = tickets
      .map((t, i) => ({ ...t, originalIndex: i }))
      .filter((t) => t.selected && t.status !== "done");

    for (const ticket of selectedTickets) {
      await generateTicketDetail(ticket.originalIndex);
    }
    setGeneratingAll(false);
  };

  // ---------- Create Jira Ticket ----------

  const createJiraTicket = async (index: number) => {
    const ticket = tickets[index];
    if (!ticket.detail) return;

    setTickets((prev) =>
      prev.map((t, i) =>
        i === index
          ? { ...t, jiraStatus: "creating", jiraError: undefined }
          : t,
      ),
    );

    // Build Jira description from the detailed ticket
    const d = ticket.detail;
    let description = `*Feature:* ${d.feature}\n\n`;
    description += `*User Story:*\n${d.userStory}\n\n`;
    description += `*Acceptance Criteria:*\n`;
    description += `{noformat}\nBackground:\n  ${d.acceptanceCriteria.background}\n\n`;

    d.acceptanceCriteria.scenarios.forEach((scenario, i) => {
      description += `Scenario ${i + 1}: ${scenario.name}\n`;
      description += `  ${scenario.given}\n`;
      description += `  ${scenario.when}\n`;
      description += `  ${scenario.then}\n\n`;
    });
    description += `{noformat}\n\n`;

    description += `*Technical Details:*\n`;
    d.technicalDetails.forEach((td) => {
      description += `· ${td}\n`;
    });

    if (d.qaNotes && d.qaNotes.length > 0) {
      description += `\n*QA Notes:*\n`;
      d.qaNotes.forEach((note) => {
        description += `· ${note}\n`;
      });
    }

    try {
      const res = await fetch("/api/jira", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jiraUrl: config.jiraUrl,
          email: config.jiraEmail,
          apiToken: config.jiraToken,
          projectKey: config.jiraProject,
          summary: d.title,
          description: description,
          issuetype: config.jiraIssueType || "Task",
          labels: d.labels || ["brd-generated"],
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create ticket");

      setTickets((prev) =>
        prev.map((t, i) =>
          i === index ? { ...t, jiraStatus: "created", jiraKey: data.key } : t,
        ),
      );
    } catch (err: any) {
      setTickets((prev) =>
        prev.map((t, i) =>
          i === index
            ? { ...t, jiraStatus: "failed", jiraError: err.message }
            : t,
        ),
      );
    }
  };

  const createAllJiraTickets = async () => {
    const readyTickets = tickets
      .map((t, i) => ({ ...t, originalIndex: i }))
      .filter(
        (t) => t.selected && t.status === "done" && t.jiraStatus !== "created",
      );

    for (const ticket of readyTickets) {
      await createJiraTicket(ticket.originalIndex);
    }
  };

  // ---------- Helpers ----------

  const toggleTicketExpand = (index: number) => {
    setTickets((prev) =>
      prev.map((t, i) => (i === index ? { ...t, expanded: !t.expanded } : t)),
    );
  };

  const toggleTicketSelect = (index: number) => {
    setTickets((prev) =>
      prev.map((t, i) => (i === index ? { ...t, selected: !t.selected } : t)),
    );
  };

  const selectAll = () => {
    const allSelected = tickets.every((t) => t.selected);
    setTickets((prev) => prev.map((t) => ({ ...t, selected: !allSelected })));
  };

  const removeTicket = (index: number) => {
    setTickets((prev) => prev.filter((_, i) => i !== index));
  };

  const selectedCount = tickets.filter((t) => t.selected).length;
  const doneCount = tickets.filter((t) => t.status === "done").length;
  const createdCount = tickets.filter((t) => t.jiraStatus === "created").length;

  const getPriorityColor = (priority: string) => {
    switch (priority?.toLowerCase()) {
      case "high":
        return "text-red-400 bg-red-900/20 border-red-800/50";
      case "medium":
        return "text-yellow-400 bg-yellow-900/20 border-yellow-800/50";
      case "low":
        return "text-green-400 bg-green-900/20 border-green-800/50";
      default:
        return "text-neutral-400 bg-neutral-900/20 border-neutral-800/50";
    }
  };

  // ---------- Render ----------

  return (
    <div className="min-h-screen bg-neutral-900 text-neutral-100 font-sans flex text-sm">
      {/* Sidebar / Config */}
      <aside
        className={cn(
          "bg-neutral-950 border-r border-neutral-800 flex flex-col transition-all duration-300",
          showConfig ? "w-80" : "w-16 overflow-hidden",
        )}
      >
        <div className="p-4 border-b border-neutral-800 flex items-center justify-between">
          <h1
            className={cn(
              "font-bold text-lg truncate",
              !showConfig && "hidden",
            )}
          >
            <span className="bg-gradient-to-r from-blue-400 to-cyan-400 bg-clip-text text-transparent">
              Extrac
            </span>
            <span className="text-white">AI</span>
            <span className="text-xs ml-2 text-neutral-500 font-normal">
              BRD Mode
            </span>
          </h1>
          <button
            onClick={() => setShowConfig(!showConfig)}
            className="p-2 hover:bg-neutral-800 rounded-md transition-colors"
          >
            <Settings size={18} />
          </button>
        </div>

        {showConfig && (
          <div className="p-4 space-y-6 overflow-y-auto flex-1">
            {/* Gemini Config */}
            <div className="space-y-3">
              <h2 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider flex items-center gap-2">
                <Sparkles size={12} />
                Gemini API
              </h2>
              <div className="flex items-center bg-neutral-900 border border-neutral-800 rounded-md px-3 py-2">
                <Key size={16} className="text-neutral-500 mr-2 shrink-0" />
                <input
                  type="password"
                  placeholder="API Key"
                  value={config.geminiApiKey}
                  onChange={(e) =>
                    setConfig({ ...config, geminiApiKey: e.target.value })
                  }
                  className="bg-transparent w-full outline-none text-neutral-300 placeholder-neutral-600"
                />
              </div>
            </div>

            {/* Temperature */}
            <div className="space-y-2">
              <div className="flex justify-between">
                <h3 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
                  Temperature
                </h3>
                <span className="text-xs text-neutral-400">
                  {config.temperature}
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.1"
                value={config.temperature}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    temperature: parseFloat(e.target.value),
                  })
                }
                className="w-full h-2 bg-neutral-800 rounded-lg appearance-none cursor-pointer accent-blue-500"
              />
            </div>

            {/* Jira Config */}
            <div className="space-y-3">
              <h2 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider flex items-center gap-2">
                <ExternalLink size={12} />
                Jira Config
              </h2>
              <div className="space-y-3">
                <div className="flex items-center bg-neutral-900 border border-neutral-800 rounded-md px-3 py-2">
                  <Server
                    size={16}
                    className="text-neutral-500 mr-2 shrink-0"
                  />
                  <input
                    type="text"
                    placeholder="Jira URL (https://my.atlassian.net)"
                    value={config.jiraUrl}
                    onChange={(e) =>
                      setConfig({ ...config, jiraUrl: e.target.value })
                    }
                    className="bg-transparent w-full outline-none text-neutral-300 placeholder-neutral-600"
                  />
                </div>
                <div className="flex items-center bg-neutral-900 border border-neutral-800 rounded-md px-3 py-2">
                  <User size={16} className="text-neutral-500 mr-2 shrink-0" />
                  <input
                    type="text"
                    placeholder="Email"
                    value={config.jiraEmail}
                    onChange={(e) =>
                      setConfig({ ...config, jiraEmail: e.target.value })
                    }
                    className="bg-transparent w-full outline-none text-neutral-300 placeholder-neutral-600"
                  />
                </div>
                <div className="flex items-center bg-neutral-900 border border-neutral-800 rounded-md px-3 py-2">
                  <Key size={16} className="text-neutral-500 mr-2 shrink-0" />
                  <input
                    type="password"
                    placeholder="API Token"
                    value={config.jiraToken}
                    onChange={(e) =>
                      setConfig({ ...config, jiraToken: e.target.value })
                    }
                    className="bg-transparent w-full outline-none text-neutral-300 placeholder-neutral-600"
                  />
                </div>
                <div className="flex items-center bg-neutral-900 border border-neutral-800 rounded-md px-3 py-2">
                  <FileText
                    size={16}
                    className="text-neutral-500 mr-2 shrink-0"
                  />
                  <input
                    type="text"
                    placeholder="Project Key (e.g. PROJ)"
                    value={config.jiraProject}
                    onChange={(e) =>
                      setConfig({ ...config, jiraProject: e.target.value })
                    }
                    className="bg-transparent w-full outline-none text-neutral-300 placeholder-neutral-600"
                  />
                </div>
                <div className="flex items-center bg-neutral-900 border border-neutral-800 rounded-md px-3 py-2">
                  <ListChecks
                    size={16}
                    className="text-neutral-500 mr-2 shrink-0"
                  />
                  <input
                    type="text"
                    placeholder="Issue Type (e.g. Task, Story, Bug)"
                    value={config.jiraIssueType}
                    onChange={(e) =>
                      setConfig({ ...config, jiraIssueType: e.target.value })
                    }
                    className="bg-transparent w-full outline-none text-neutral-300 placeholder-neutral-600"
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col h-screen overflow-hidden">
        {/* Top Bar */}
        <header className="h-16 border-b border-neutral-800 bg-neutral-900/50 backdrop-blur-md flex items-center px-6 gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setStep("upload")}
              className={cn(
                "flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all",
                step === "upload"
                  ? "bg-blue-600/20 text-blue-400 border border-blue-600/30"
                  : "text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800",
              )}
            >
              <Upload size={16} />
              BRD Input
            </button>
            <ChevronRight size={16} className="text-neutral-600" />
            <button
              onClick={() => tickets.length > 0 && setStep("tickets")}
              disabled={tickets.length === 0}
              className={cn(
                "flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all",
                step === "tickets"
                  ? "bg-blue-600/20 text-blue-400 border border-blue-600/30"
                  : "text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800",
                tickets.length === 0 && "opacity-40 cursor-not-allowed",
              )}
            >
              <ListChecks size={16} />
              Tickets ({tickets.length})
            </button>
          </div>

          {/* Stats */}
          {tickets.length > 0 && (
            <div className="ml-auto flex items-center gap-4 text-xs text-neutral-500">
              <span>
                <span className="text-blue-400 font-medium">
                  {selectedCount}
                </span>{" "}
                selected
              </span>
              <span>
                <span className="text-green-400 font-medium">{doneCount}</span>{" "}
                detailed
              </span>
              <span>
                <span className="text-cyan-400 font-medium">
                  {createdCount}
                </span>{" "}
                in Jira
              </span>
            </div>
          )}
        </header>

        {/* Content */}
        <div className="flex-1 overflow-hidden">
          {step === "upload" && (
            <div className="h-full flex flex-col items-center justify-center p-8">
              <div className="w-full max-w-4xl space-y-6">
                {/* Header */}
                <div className="text-center mb-8">
                  <h2 className="text-3xl font-bold bg-gradient-to-r from-blue-400 via-cyan-400 to-blue-500 bg-clip-text text-transparent mb-3">
                    Business Requirements → Jira Tickets
                  </h2>
                  <p className="text-neutral-400 text-base max-w-2xl mx-auto">
                    Upload or paste your BRD document. The AI will extract every
                    functional requirement and generate detailed Jira tickets
                    with user stories, acceptance criteria, and technical
                    details.
                  </p>
                </div>

                {/* Drop Zone */}
                <div
                  onDrop={handleDrop}
                  onDragOver={handleDragOver}
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-neutral-700 hover:border-blue-500/50 rounded-xl p-8 text-center cursor-pointer transition-all group hover:bg-blue-900/5"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".txt,.md,.doc,.docx,.rtf,.pdf"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <Upload
                    size={40}
                    className="mx-auto mb-3 text-neutral-600 group-hover:text-blue-400 transition-colors"
                  />
                  <p className="text-neutral-400 group-hover:text-neutral-300 transition-colors">
                    {brdFileName ? (
                      <>
                        <span className="text-blue-400 font-medium">
                          {brdFileName}
                        </span>{" "}
                        loaded — click to change
                      </>
                    ) : (
                      <>
                        Drop your BRD file here or{" "}
                        <span className="text-blue-400 font-medium">
                          click to browse
                        </span>
                      </>
                    )}
                  </p>
                  <p className="text-xs text-neutral-600 mt-2">
                    Supports .txt, .md, .rtf files
                  </p>
                </div>

                {/* Or Paste */}
                <div className="relative">
                  <div className="absolute inset-x-0 top-0 flex items-center justify-center -mt-3">
                    <span className="bg-neutral-900 px-3 text-neutral-600 text-xs uppercase tracking-wider">
                      or paste content directly
                    </span>
                  </div>
                  <textarea
                    value={brdContent}
                    onChange={(e) => setBrdContent(e.target.value)}
                    placeholder="Paste your BRD content here..."
                    rows={12}
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-5 py-4 mt-3 text-neutral-300 placeholder-neutral-600 focus:border-blue-500/50 outline-none resize-none font-mono text-sm leading-relaxed transition-colors"
                  />
                </div>

                {/* Analyze Button */}
                <div className="flex justify-center">
                  <button
                    onClick={analyzeBrd}
                    disabled={
                      !brdContent.trim() || !config.geminiApiKey || analyzingBrd
                    }
                    className="flex items-center gap-3 bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-500 hover:to-cyan-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold px-8 py-3 rounded-xl shadow-lg shadow-blue-900/30 transition-all text-base"
                  >
                    {analyzingBrd ? (
                      <Loader2 size={20} className="animate-spin" />
                    ) : (
                      <Sparkles size={20} />
                    )}
                    {analyzingBrd ? "Analyzing BRD..." : "Extract Requirements"}
                  </button>
                </div>

                {!config.geminiApiKey && (
                  <p className="text-center text-xs text-amber-500/80">
                    ⚠️ Please configure your Gemini API Key in the sidebar
                  </p>
                )}
              </div>
            </div>
          )}

          {step === "tickets" && (
            <div className="h-full flex flex-col overflow-hidden">
              {/* Ticket Actions Bar */}
              <div className="px-6 py-3 border-b border-neutral-800 bg-neutral-900/50 flex items-center gap-3">
                <button
                  onClick={selectAll}
                  className="text-xs text-blue-400 hover:text-blue-300 transition-colors px-3 py-1.5 border border-blue-800/30 rounded-lg hover:bg-blue-900/10"
                >
                  {tickets.every((t) => t.selected)
                    ? "Deselect All"
                    : "Select All"}
                </button>

                <button
                  onClick={generateAllTicketDetails}
                  disabled={
                    generatingAll || selectedCount === 0 || !config.geminiApiKey
                  }
                  className="flex items-center gap-2 text-xs bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-500 hover:to-cyan-500 disabled:opacity-40 text-white px-4 py-1.5 rounded-lg font-medium transition-all"
                >
                  {generatingAll ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Sparkles size={14} />
                  )}
                  {generatingAll
                    ? "Generating..."
                    : `Generate Details (${selectedCount})`}
                </button>

                <div className="ml-auto flex items-center gap-3">
                  <button
                    onClick={() => setStep("upload")}
                    className="flex items-center gap-2 text-xs text-neutral-400 hover:text-neutral-200 px-3 py-1.5 border border-neutral-800 rounded-lg hover:bg-neutral-800 transition-colors"
                  >
                    <RotateCcw size={14} />
                    New BRD
                  </button>

                  <button
                    onClick={createAllJiraTickets}
                    disabled={
                      doneCount === 0 ||
                      !config.jiraUrl ||
                      !config.jiraEmail ||
                      !config.jiraToken ||
                      !config.jiraProject
                    }
                    className="flex items-center gap-2 text-xs bg-gradient-to-r from-green-600 to-emerald-600 hover:from-green-500 hover:to-emerald-500 disabled:opacity-40 text-white px-4 py-1.5 rounded-lg font-medium transition-all"
                  >
                    <Send size={14} />
                    Push All to Jira ({doneCount})
                  </button>
                </div>
              </div>

              {/* Ticket List */}
              <div className="flex-1 overflow-y-auto p-6 space-y-3">
                {tickets.map((ticket, idx) => (
                  <div
                    key={idx}
                    className={cn(
                      "bg-neutral-950/80 border rounded-xl overflow-hidden transition-all",
                      ticket.selected
                        ? "border-blue-800/40"
                        : "border-neutral-800/60",
                      ticket.jiraStatus === "created" && "border-green-800/40",
                    )}
                  >
                    {/* Ticket Header */}
                    <div
                      className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-neutral-800/30 transition-colors"
                      onClick={() => toggleTicketExpand(idx)}
                    >
                      {/* Checkbox */}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleTicketSelect(idx);
                        }}
                        className={cn(
                          "w-5 h-5 rounded border-2 flex items-center justify-center transition-all shrink-0",
                          ticket.selected
                            ? "bg-blue-500 border-blue-500"
                            : "border-neutral-600 hover:border-neutral-400",
                        )}
                      >
                        {ticket.selected && (
                          <CheckCircle size={12} className="text-white" />
                        )}
                      </button>

                      {/* Expand Arrow */}
                      <div className="shrink-0 text-neutral-500">
                        {ticket.expanded ? (
                          <ChevronDown size={16} />
                        ) : (
                          <ChevronRight size={16} />
                        )}
                      </div>

                      {/* Status Dot */}
                      <div
                        className={cn("w-2.5 h-2.5 rounded-full shrink-0", {
                          "bg-neutral-600": ticket.status === "idle",
                          "bg-yellow-500 animate-pulse":
                            ticket.status === "generating",
                          "bg-green-500": ticket.status === "done",
                          "bg-red-500": ticket.status === "error",
                        })}
                      />

                      {/* Title */}
                      <span className="flex-1 font-medium text-neutral-200 truncate">
                        {ticket.title}
                      </span>

                      {/* Priority Badge */}
                      {ticket.detail?.priority && (
                        <span
                          className={cn(
                            "text-xs px-2 py-0.5 rounded-full border font-medium",
                            getPriorityColor(ticket.detail.priority),
                          )}
                        >
                          {ticket.detail.priority}
                        </span>
                      )}

                      {/* Feature Badge */}
                      {ticket.detail?.feature && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-blue-900/20 text-blue-400 border border-blue-800/40 max-w-[200px] truncate">
                          {ticket.detail.feature}
                        </span>
                      )}

                      {/* Action Buttons */}
                      <div
                        className="flex items-center gap-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {ticket.status === "idle" && (
                          <button
                            onClick={() => generateTicketDetail(idx)}
                            disabled={!config.geminiApiKey}
                            className="text-xs px-3 py-1 bg-blue-600/80 hover:bg-blue-500 disabled:opacity-40 text-white rounded-lg font-medium transition-colors"
                          >
                            Generate
                          </button>
                        )}

                        {ticket.status === "done" &&
                          ticket.jiraStatus !== "created" && (
                            <button
                              onClick={() => createJiraTicket(idx)}
                              disabled={
                                ticket.jiraStatus === "creating" ||
                                !config.jiraUrl
                              }
                              className="flex items-center gap-1.5 text-xs px-3 py-1 bg-green-600/80 hover:bg-green-500 disabled:opacity-40 text-white rounded-lg font-medium transition-colors"
                            >
                              {ticket.jiraStatus === "creating" ? (
                                <Loader2 size={12} className="animate-spin" />
                              ) : (
                                <Send size={12} />
                              )}
                              {ticket.jiraStatus === "failed"
                                ? "Retry Jira"
                                : "Push to Jira"}
                            </button>
                          )}

                        {ticket.jiraStatus === "created" && (
                          <span className="flex items-center gap-1.5 text-xs px-3 py-1 bg-green-900/30 text-green-400 border border-green-800/40 rounded-lg font-medium">
                            <CheckCheck size={12} />
                            {ticket.jiraKey}
                          </span>
                        )}

                        {ticket.jiraStatus === "failed" && (
                          <span
                            className="flex items-center gap-1.5 text-xs px-3 py-1 bg-red-900/30 text-red-400 border border-red-800/40 rounded-lg font-medium max-w-xs truncate"
                            title={ticket.jiraError}
                          >
                            <AlertCircle size={12} className="shrink-0" />
                            {ticket.jiraError}
                          </span>
                        )}

                        <button
                          onClick={() => removeTicket(idx)}
                          className="p-1 text-neutral-600 hover:text-red-400 transition-colors"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    {/* Expanded Detail */}
                    {ticket.expanded && (
                      <div className="border-t border-neutral-800/60">
                        {ticket.status === "idle" && (
                          <div className="p-6 text-center text-neutral-600">
                            <Sparkles
                              size={32}
                              className="mx-auto mb-3 opacity-30"
                            />
                            <p>
                              Click &quot;Generate&quot; to create detailed
                              ticket content
                            </p>
                          </div>
                        )}

                        {ticket.status === "generating" && (
                          <div className="p-6 text-center text-neutral-500">
                            <Loader2
                              size={32}
                              className="mx-auto mb-3 animate-spin opacity-40"
                            />
                            <p>Generating ticket details from BRD context...</p>
                          </div>
                        )}

                        {ticket.status === "error" && (
                          <div className="p-4 m-4 bg-red-900/10 border border-red-900/30 rounded-lg text-red-400 text-sm flex items-start gap-2">
                            <AlertCircle
                              size={16}
                              className="mt-0.5 shrink-0"
                            />
                            <div>
                              <p className="font-medium">Generation Failed</p>
                              <p className="text-red-400/70 mt-1">
                                {ticket.error}
                              </p>
                              <button
                                onClick={() => generateTicketDetail(idx)}
                                className="mt-2 text-xs px-3 py-1 bg-red-900/30 hover:bg-red-900/50 rounded-lg transition-colors"
                              >
                                Retry
                              </button>
                            </div>
                          </div>
                        )}

                        {ticket.status === "done" && ticket.detail && (
                          <div className="p-5 space-y-5">
                            {/* User Story */}
                            <div>
                              <label className="text-xs font-semibold text-neutral-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                                <User size={12} />
                                User Story
                              </label>
                              <div className="bg-neutral-900/80 border border-neutral-800 rounded-lg p-4 text-neutral-300 leading-relaxed italic">
                                {ticket.detail.userStory}
                              </div>
                            </div>

                            {/* Acceptance Criteria */}
                            <div>
                              <label className="text-xs font-semibold text-neutral-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                                <CheckCircle size={12} />
                                Acceptance Criteria
                              </label>
                              <div className="bg-neutral-900/80 border border-neutral-800 rounded-lg p-4 font-mono text-xs space-y-4">
                                <div className="text-cyan-400">
                                  <span className="text-neutral-500">
                                    Background:
                                  </span>{" "}
                                  {ticket.detail.acceptanceCriteria.background}
                                </div>
                                {ticket.detail.acceptanceCriteria.scenarios.map(
                                  (scenario, si) => (
                                    <div
                                      key={si}
                                      className="border-t border-neutral-800 pt-3 space-y-1"
                                    >
                                      <div className="text-blue-400 font-semibold mb-2">
                                        Scenario {si + 1}: {scenario.name}
                                      </div>
                                      <div className="text-green-400 ml-4">
                                        <span className="text-neutral-500 font-medium">
                                          Given{" "}
                                        </span>
                                        {scenario.given.replace(
                                          /^Given\s*/i,
                                          "",
                                        )}
                                      </div>
                                      <div className="text-yellow-400 ml-4">
                                        <span className="text-neutral-500 font-medium">
                                          When{" "}
                                        </span>
                                        {scenario.when.replace(/^When\s*/i, "")}
                                      </div>
                                      <div className="text-purple-400 ml-4">
                                        <span className="text-neutral-500 font-medium">
                                          Then{" "}
                                        </span>
                                        {scenario.then.replace(/^Then\s*/i, "")}
                                      </div>
                                    </div>
                                  ),
                                )}
                              </div>
                            </div>

                            {/* Technical Details */}
                            <div>
                              <label className="text-xs font-semibold text-neutral-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                                <Settings size={12} />
                                Technical Details
                              </label>
                              <div className="bg-neutral-900/80 border border-neutral-800 rounded-lg p-4 space-y-2">
                                {ticket.detail.technicalDetails.map(
                                  (td, ti) => (
                                    <div
                                      key={ti}
                                      className="flex items-start gap-2 text-neutral-300 text-sm"
                                    >
                                      <span className="text-blue-400 mt-1 shrink-0">
                                        ·
                                      </span>
                                      {td}
                                    </div>
                                  ),
                                )}
                              </div>
                            </div>

                            {/* QA Notes */}
                            {ticket.detail.qaNotes &&
                              ticket.detail.qaNotes.length > 0 && (
                                <div>
                                  <label className="text-xs font-semibold text-neutral-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                                    <Eye size={12} />
                                    QA Notes
                                  </label>
                                  <div className="bg-neutral-900/80 border border-neutral-800 rounded-lg p-4 space-y-2">
                                    {ticket.detail.qaNotes.map((note, ni) => (
                                      <div
                                        key={ni}
                                        className="flex items-start gap-2 text-neutral-400 text-sm"
                                      >
                                        <span className="text-amber-400 mt-1 shrink-0">
                                          ·
                                        </span>
                                        {note}
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                            {/* Labels */}
                            <div className="flex items-center gap-2 flex-wrap">
                              {ticket.detail.labels.map((label, li) => (
                                <span
                                  key={li}
                                  className="text-xs px-2 py-0.5 rounded-full bg-neutral-800 text-neutral-400 border border-neutral-700"
                                >
                                  {label}
                                </span>
                              ))}
                            </div>

                            {/* Jira Status Messages */}
                            {ticket.jiraStatus === "created" &&
                              ticket.jiraKey && (
                                <div className="p-3 bg-green-900/10 border border-green-900/30 rounded-lg flex items-center gap-2 text-green-400 text-sm">
                                  <CheckCheck size={16} />
                                  Ticket created successfully:{" "}
                                  <span className="font-bold">
                                    {ticket.jiraKey}
                                  </span>
                                </div>
                              )}

                            {ticket.jiraStatus === "failed" && (
                              <div className="p-3 bg-red-900/10 border border-red-900/30 rounded-lg text-red-400 text-sm flex items-start gap-2">
                                <AlertCircle
                                  size={16}
                                  className="mt-0.5 shrink-0"
                                />
                                Failed to create ticket: {ticket.jiraError}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
