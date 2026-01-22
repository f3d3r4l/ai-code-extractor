"use client";

import { useState, useEffect } from "react";
import {
  Folder,
  FileCode,
  Settings,
  Play,
  CheckCircle,
  AlertCircle,
  FileText,
  ChevronRight,
  Save,
  Key,
  User,
  Server,
} from "lucide-react";
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";

// Utility for class merging
function cn(...inputs: any[]) {
  return twMerge(clsx(inputs));
}

interface FileItem {
  name: string;
  isDirectory: boolean;
  path: string;
}

interface AnalysisResult {
  fileName: string;
  filePath: string;
  summary: string;
  description: string;
  issuetype: string;
  labels: string[];
  status: "pending" | "analyzing" | "done" | "error";
  jiraStatus?: "idle" | "creating" | "created" | "failed";
  jiraLink?: string;
  error?: string;
}

export default function Home() {
  // Config State
  const [config, setConfig] = useState({
    geminiApiKey: "",
    jiraUrl: "",
    jiraEmail: "",
    jiraToken: "",
    jiraProject: "",
    temperature: 0.7,
  });
  const [showConfig, setShowConfig] = useState(true);

  // File System State
  const [currentPath, setCurrentPath] = useState("");
  const [files, setFiles] = useState<FileItem[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<Set<string>>(new Set());

  // Analysis State
  const [results, setResults] = useState<AnalysisResult[]>([]);
  const [analyzing, setAnalyzing] = useState(false);

  // Load files when path changes
  const fetchFiles = async (path: string) => {
    setLoadingFiles(true);
    try {
      const res = await fetch(`/api/files?path=${encodeURIComponent(path)}`);
      const data = await res.json();
      if (res.ok) {
        setFiles(data.files);
        // Clear selection when changing directory (optional choice)
        // setSelectedFiles(new Set());
      } else {
        console.error(data.error);
        setFiles([]); // Clear files on error
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingFiles(false);
    }
  };

  useEffect(() => {
    // Initial load if path is set (maybe from local storage later)
    if (currentPath) fetchFiles(currentPath);
  }, [currentPath]);

  const handleNavigate = (path: string) => {
    setCurrentPath(path);
  };

  const handleUpDir = () => {
    // Simple parent dir logic
    if (!currentPath) return;
    const parts = currentPath.split("/");
    parts.pop();
    // Handle root / case properly? Assume linux/mac paths for now
    const newPath = parts.join("/") || "/";
    setCurrentPath(newPath);
  };

  const toggleFileSelection = (filePath: string) => {
    const next = new Set(selectedFiles);
    if (next.has(filePath)) next.delete(filePath);
    else next.add(filePath);
    setSelectedFiles(next);
  };

  const selectAllFiles = () => {
    const allFilePaths = files.filter((f) => !f.isDirectory).map((f) => f.path);
    const allSelected = allFilePaths.every((path) => selectedFiles.has(path));

    if (allSelected) {
      setSelectedFiles(new Set());
    } else {
      setSelectedFiles(new Set(allFilePaths));
    }
  };

  const startAnalysis = async () => {
    if (selectedFiles.size === 0) return;
    setAnalyzing(true);
    setShowConfig(false);

    // Prepare initial results state
    const filesToAnalyze = Array.from(selectedFiles);
    const initialResults: AnalysisResult[] = filesToAnalyze.map((path) => ({
      fileName: path.split("/").pop() || path,
      filePath: path,
      summary: "",
      description: "",
      issuetype: "Task",
      labels: [],
      status: "pending",
    }));
    setResults(initialResults);

    // Process sequentially or parallel? Parallel is faster but might hit rate limits.
    // Let's do parallel for now with Promise.all
    await Promise.all(
      initialResults.map(async (item, index) => {
        // Update status to analyzing
        setResults((prev) =>
          prev.map((r, i) => (i === index ? { ...r, status: "analyzing" } : r)),
        );

        try {
          // 1. Read file content
          const readRes = await fetch(
            `/api/files?action=read&path=${encodeURIComponent(item.filePath)}`,
          );
          const readData = await readRes.json();

          if (!readRes.ok)
            throw new Error(readData.error || "Failed to read file");

          // 2. Analyze with Gemini
          const analyzeRes = await fetch("/api/analyze", {
            method: "POST",
            body: JSON.stringify({
              apiKey: config.geminiApiKey,
              fileContent: readData.content,
              fileName: item.fileName,
              temperature: config.temperature,
            }),
          });
          const analyzeData = await analyzeRes.json();

          if (!analyzeRes.ok)
            throw new Error(analyzeData.error || "Msg from AI failed");

          setResults((prev) =>
            prev.map((r, i) =>
              i === index
                ? {
                    ...r,
                    status: "done",
                    summary: analyzeData.summary,
                    description: analyzeData.description,
                    issuetype: analyzeData.issuetype || "Task",
                    labels: analyzeData.labels || [],
                  }
                : r,
            ),
          );
        } catch (err: any) {
          setResults((prev) =>
            prev.map((r, i) =>
              i === index ? { ...r, status: "error", error: err.message } : r,
            ),
          );
        }
      }),
    );

    setAnalyzing(false);
  };

  const createJiraTicket = async (index: number) => {
    const result = results[index];
    if (result.status !== "done") return;

    setResults((prev) =>
      prev.map((r, i) => (i === index ? { ...r, jiraStatus: "creating" } : r)),
    );

    try {
      const res = await fetch("/api/jira", {
        method: "POST",
        body: JSON.stringify({
          jiraUrl: config.jiraUrl,
          email: config.jiraEmail,
          apiToken: config.jiraToken,
          projectKey: config.jiraProject,
          summary: result.summary,
          description: result.description,
          issuetype: result.issuetype,
          labels: result.labels,
        }),
      });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error);

      setResults((prev) =>
        prev.map((r, i) =>
          i === index ? { ...r, jiraStatus: "created", jiraLink: data.key } : r,
        ),
      ); // data.key or data.self
    } catch (err: any) {
      setResults((prev) =>
        prev.map((r, i) =>
          i === index ? { ...r, jiraStatus: "failed", error: err.message } : r,
        ),
      );
    }
  };

  return (
    <div className="min-h-screen bg-neutral-900 text-neutral-100 font-sans flex text-sm">
      {/* Sidebar / Config */}
      <aside
        className={cn(
          "w-80 bg-neutral-950 border-r border-neutral-800 flex flex-col transition-all duration-300",
          !showConfig && "w-16 overflow-hidden",
        )}
      >
        <div className="p-4 border-b border-neutral-800 flex items-center justify-between">
          <h1
            className={cn(
              "font-bold text-lg text-blue-400 truncate",
              !showConfig && "hidden",
            )}
          >
            Extrac<span className="text-white">AI</span>
          </h1>
          <button
            onClick={() => setShowConfig(!showConfig)}
            className="p-2 hover:bg-neutral-800 rounded-md"
          >
            <Settings size={18} />
          </button>
        </div>

        {showConfig && (
          <div className="p-4 space-y-6 overflow-y-auto flex-1">
            <div className="space-y-3">
              <h2 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
                Gemini API
              </h2>
              <div className="flex items-center bg-neutral-900 border border-neutral-800 rounded-md px-3 py-2">
                <Key size={16} className="text-neutral-500 mr-2" />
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

            <div className="mt-4 space-y-2">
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

            <div className="space-y-3">
              <h2 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
                Jira Config
              </h2>
              <div className="space-y-3">
                <div className="flex items-center bg-neutral-900 border border-neutral-800 rounded-md px-3 py-2">
                  <Server size={16} className="text-neutral-500 mr-2" />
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
                  <User size={16} className="text-neutral-500 mr-2" />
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
                  <Key size={16} className="text-neutral-500 mr-2" />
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
                  <FileText size={16} className="text-neutral-500 mr-2" />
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
              </div>
            </div>
          </div>
        )}
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col h-screen overflow-hidden">
        {/* Top Bar / Path Navigator */}
        <header className="h-16 border-b border-neutral-800 bg-neutral-900/50 backdrop-blur-md flex items-center px-6 gap-4">
          <div className="flex-1 flex items-center gap-2">
            <span className="text-neutral-500">Location:</span>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                fetchFiles(currentPath);
              }}
              className="flex-1"
            >
              <input
                type="text"
                value={currentPath}
                onChange={(e) => setCurrentPath(e.target.value)}
                placeholder="/Users/username/project/src..."
                className="w-full bg-neutral-800/50 border border-neutral-700 rounded px-3 py-1.5 text-neutral-200 focus:border-blue-500 outline-none transition-colors"
              />
            </form>
            <button
              onClick={() => fetchFiles(currentPath)}
              className="bg-blue-600 hover:bg-blue-500 text-white px-4 py-1.5 rounded font-medium transition-colors"
            >
              Load
            </button>
            <button
              onClick={handleUpDir}
              className="bg-neutral-800 hover:bg-neutral-700 text-white px-3 py-1.5 rounded font-medium transition-colors"
            >
              Up
            </button>
          </div>
        </header>

        {/* Workspace Split */}
        <div className="flex-1 flex overflow-hidden">
          {/* File Explorer */}
          <div className="w-1/3 border-r border-neutral-800 flex flex-col bg-neutral-900/30">
            <div className="p-3 border-b border-neutral-800 bg-neutral-900/50 flex justify-between items-center">
              <h3 className="font-medium text-neutral-400">File Explorer</h3>
              <div className="flex items-center gap-3">
                <button
                  onClick={selectAllFiles}
                  disabled={files.length === 0}
                  className="text-xs text-blue-400 hover:text-blue-300 transition-colors"
                >
                  {files.filter((f) => !f.isDirectory).length > 0 &&
                  files
                    .filter((f) => !f.isDirectory)
                    .every((f) => selectedFiles.has(f.path))
                    ? "Deselect All"
                    : "Select All"}
                </button>
                <span className="text-xs text-neutral-500">
                  {files.length} items
                </span>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {loadingFiles ? (
                <div className="text-center py-10 text-neutral-600 animate-pulse">
                  Loading directory...
                </div>
              ) : files.length === 0 ? (
                <div className="text-center py-10 text-neutral-600">
                  No files found or empty path
                </div>
              ) : (
                files.map((file) => (
                  <div
                    key={file.path}
                    className={cn(
                      "flex items-center p-2 rounded cursor-pointer select-none transition-colors group",
                      file.isDirectory
                        ? "text-neutral-300 hover:bg-neutral-800"
                        : "text-neutral-400 hover:bg-neutral-800",
                      selectedFiles.has(file.path) && !file.isDirectory
                        ? "bg-blue-900/20 text-blue-300 hover:bg-blue-900/30"
                        : "",
                    )}
                    onClick={() => {
                      if (file.isDirectory) handleNavigate(file.path);
                      else toggleFileSelection(file.path);
                    }}
                  >
                    {file.isDirectory ? (
                      <Folder size={16} className="mr-2 text-yellow-600" />
                    ) : (
                      <FileCode size={16} className="mr-2 text-blue-500" />
                    )}
                    <span className="truncate flex-1">{file.name}</span>
                    {!file.isDirectory && (
                      <div
                        className={cn(
                          "w-4 h-4 rounded border border-neutral-600 flex items-center justify-center transition-opacity",
                          selectedFiles.has(file.path)
                            ? "bg-blue-500 border-blue-500 opacity-100"
                            : "opacity-0 group-hover:opacity-100",
                        )}
                      >
                        {selectedFiles.has(file.path) && (
                          <CheckCircle size={10} className="text-white" />
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
            <div className="p-4 border-t border-neutral-800 bg-neutral-900">
              <button
                onClick={startAnalysis}
                disabled={selectedFiles.size === 0 || analyzing}
                className="w-full bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-500 hover:to-cyan-500 disabled:opacity-50 text-white font-medium py-2 rounded-lg shadow-lg shadow-blue-900/20 transition-all flex items-center justify-center gap-2"
              >
                {analyzing ? (
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <Play size={16} fill="currentColor" />
                )}
                {analyzing
                  ? "Analyzing..."
                  : `Analyze Selected (${selectedFiles.size})`}
              </button>
            </div>
          </div>

          {/* Results / Details */}
          <div className="flex-1 flex flex-col bg-neutral-950/50">
            <div className="p-4 border-b border-neutral-800 flex justify-between items-center">
              <h3 className="font-medium text-neutral-300">
                Generated Tickets
              </h3>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {results.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-neutral-600">
                  <FileText size={48} className="mb-4 opacity-20" />
                  <p>Select files and run analysis to generate Jira tickets</p>
                </div>
              ) : (
                results.map((result, idx) => (
                  <div
                    key={idx}
                    className="bg-neutral-900 border border-neutral-800 rounded-lg overflow-hidden shadow-sm hover:shadow-md transition-shadow"
                  >
                    <div className="p-4 bg-neutral-800/50 border-b border-neutral-800 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div
                          className={cn("w-2 h-2 rounded-full", {
                            "bg-yellow-500": result.status === "analyzing",
                            "bg-green-500": result.status === "done",
                            "bg-red-500": result.status === "error",
                            "bg-neutral-500": result.status === "pending",
                          })}
                        />
                        <span className="font-medium text-neutral-200">
                          {result.fileName}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {result.status === "done" && (
                          <button
                            onClick={() => createJiraTicket(idx)}
                            disabled={
                              result.jiraStatus === "creating" ||
                              result.jiraStatus === "created"
                            }
                            className={cn(
                              "text-xs px-3 py-1.5 rounded font-medium flex items-center gap-1.5 transition-colors",
                              result.jiraStatus === "created"
                                ? "bg-green-900/30 text-green-400 border border-green-800"
                                : "bg-blue-600 hover:bg-blue-500 text-white",
                            )}
                          >
                            {result.jiraStatus === "creating" && (
                              <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                            )}
                            {result.jiraStatus === "created"
                              ? "Ticket Created"
                              : "Create in Jira"}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="p-4 space-y-4">
                      {result.status === "error" && (
                        <div className="p-3 bg-red-900/10 border border-red-900/50 rounded text-red-400 text-sm flex items-start gap-2">
                          <AlertCircle size={16} className="mt-0.5" />
                          {result.error}
                        </div>
                      )}

                      {result.status === "done" && (
                        <>
                          <div>
                            <label className="text-xs font-semibold text-neutral-500 uppercase">
                              Summary
                            </label>
                            <input
                              value={result.summary}
                              onChange={(e) => {
                                const newVal = e.target.value;
                                setResults((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, summary: newVal } : r,
                                  ),
                                );
                              }}
                              className="w-full bg-neutral-950 border border-neutral-800 rounded px-3 py-2 mt-1 text-neutral-200 focus:border-blue-500 outline-none"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-semibold text-neutral-500 uppercase">
                              Description
                            </label>
                            <textarea
                              value={result.description}
                              onChange={(e) => {
                                const newVal = e.target.value;
                                setResults((prev) =>
                                  prev.map((r, i) =>
                                    i === idx
                                      ? { ...r, description: newVal }
                                      : r,
                                  ),
                                );
                              }}
                              rows={6}
                              className="w-full bg-neutral-950 border border-neutral-800 rounded px-3 py-2 mt-1 text-neutral-300 focus:border-blue-500 outline-none font-mono text-sm leading-relaxed"
                            />
                          </div>
                          <div className="flex gap-4">
                            <div>
                              <label className="text-xs font-semibold text-neutral-500 uppercase">
                                Issue Type
                              </label>
                              <input
                                value={result.issuetype}
                                onChange={(e) => {
                                  const newVal = e.target.value;
                                  setResults((prev) =>
                                    prev.map((r, i) =>
                                      i === idx
                                        ? { ...r, issuetype: newVal }
                                        : r,
                                    ),
                                  );
                                }}
                                className="block bg-neutral-950 border border-neutral-800 rounded px-3 py-1.5 mt-1 text-neutral-300 focus:border-blue-500 outline-none text-sm"
                              />
                            </div>
                          </div>

                          {result.jiraStatus === "created" &&
                            result.jiraLink && (
                              <div className="mt-2 p-2 bg-green-900/20 border border-green-900/50 rounded flex items-center justify-between">
                                <span className="text-green-400 text-sm">
                                  Ticket created successfully! Key:{" "}
                                  {result.jiraLink}
                                </span>
                              </div>
                            )}
                          {result.jiraStatus === "failed" && (
                            <div className="mt-2 p-2 bg-red-900/20 border border-red-900/50 rounded text-red-400 text-sm">
                              Failed to create ticket: {result.error}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
