"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Activity, Bot, Workflow, Database, Zap, LayoutDashboard,
  Plus, Search, Bell, Settings, Users, KeyRound, ShieldCheck,
  FileText, Clock3, CircleCheck, AlertCircle, Play, Pause,
  Trash2, Upload, RefreshCw, X, ArrowUpRight, Terminal,
  Menu, Cpu, ChevronRight
} from "lucide-react";

const API = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:14401/api/v1").replace(/\/$/, "");
const WORKSPACE = "agentsphere-demo";

type Entity = {
  id: string;
  name?: string;
  instructions?: string;
  description?: string;
  status?: string;
  enabled?: boolean;
  originalName?: string;
  agentName?: string;
  prompt?: string;
  output?: string;
  trace?: any[];
  createdAt?: string;
  [key: string]: any;
};

type Section =
  | "Overview" | "AI Agents" | "Workflows" | "Knowledge"
  | "Tools Registry" | "Executions" | "Approvals"
  | "Team & Tenants" | "API Keys" | "Settings";

const navigation = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "AI Agents", icon: Bot },
  { label: "Workflows", icon: Workflow },
  { label: "Knowledge", icon: Database },
  { label: "Tools Registry", icon: Zap },
  { label: "Executions", icon: Activity },
  { label: "Approvals", icon: ShieldCheck },
  { label: "Team & Tenants", icon: Users },
  { label: "API Keys", icon: KeyRound },
  { label: "Settings", icon: Settings }
] as const;

async function api(path: string, options: RequestInit = {}) {
  const accessKey = "agentsphere_access_token";
  const refreshKey = "agentsphere_refresh_token";

  const headers = new Headers(options.headers);

  headers.set("x-workspace-id", WORKSPACE);

  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }

  const send = (token: string | null) => {
    const requestHeaders = new Headers(headers);

    if (token) {
      requestHeaders.set("Authorization", `Bearer ${token}`);
    }

    return fetch(`${API}${path}`, {
      ...options,
      headers: requestHeaders,
      cache: "no-store"
    });
  };

  let token = localStorage.getItem(accessKey);

  if (!token) {
    throw new Error("Authentication required. Please sign in.");
  }

  let response = await send(token);

  if (response.status === 401) {
    const refreshToken = localStorage.getItem(refreshKey);

    if (!refreshToken) {
      window.dispatchEvent(new Event("agentsphere:auth-expired"));
      throw new Error("Session expired. Please sign in again.");
    }

    try {
      const refreshResponse = await fetch(`${API}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
        cache: "no-store"
      });

      const refreshResult = await refreshResponse.json().catch(() => ({}));

      if (
        !refreshResponse.ok ||
        refreshResult.success === false ||
        !refreshResult.data?.accessToken ||
        !refreshResult.data?.refreshToken
      ) {
        throw new Error("Token refresh rejected.");
      }

      const newAccessToken: string = refreshResult.data.accessToken;
      const newRefreshToken: string = refreshResult.data.refreshToken;

      localStorage.setItem(accessKey, newAccessToken);
      localStorage.setItem(refreshKey, newRefreshToken);

      token = newAccessToken;
      response = await send(newAccessToken);
    } catch {
      localStorage.removeItem(accessKey);
      localStorage.removeItem(refreshKey);
      localStorage.removeItem("agentsphere_user");

      window.dispatchEvent(new Event("agentsphere:auth-expired"));

      throw new Error("Your session expired. Please sign in again.");
    }
  }

  const result = await response.json().catch(() => ({}));

  if (!response.ok || result.success === false) {
    throw new Error(
      result?.error?.message ||
      result?.message ||
      `Request failed (${response.status})`
    );
  }

  return result.data;
}

function dateLabel(value?: string) {
  if (!value) return "Recently";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Recently" : date.toLocaleString();
}

export default function Dashboard() {
  const [active, setActive] = useState<Section>("Overview");
  const [agents, setAgents] = useState<Entity[]>([]);
  const [workflows, setWorkflows] = useState<Entity[]>([]);
  const [tools, setTools] = useState<Entity[]>([]);
  const [knowledge, setKnowledge] = useState<Entity[]>([]);
  const [executions, setExecutions] = useState<Entity[]>([]);
  const [apiStatus, setApiStatus] = useState("Checking");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [mobileMenu, setMobileMenu] = useState(false);

  const [agentName, setAgentName] = useState("");
  const [instructions, setInstructions] = useState("");
  const [model, setModel] = useState("mock-model");

  const [workflowName, setWorkflowName] = useState("");
  const [workflowSteps, setWorkflowSteps] = useState("1");

  const [toolName, setToolName] = useState("");
  const [toolDescription, setToolDescription] = useState("");

  const [selectedAgent, setSelectedAgent] = useState("");
  const [prompt, setPrompt] = useState("");
  const [latestExecution, setLatestExecution] = useState<Entity | null>(null);

  const [uploadFile, setUploadFile] = useState<File | null>(null);

  const [modal, setModal] = useState<"agent" | "workflow" | "tool" | "execution" | null>(null);

  const loadData = useCallback(async (showLoader = true) => {
    if (showLoader) setLoading(true);
    setError("");

    try {
      const [agentData, workflowData, toolData, knowledgeData, executionData] =
        await Promise.all([
          api("/agents"),
          api("/workflows"),
          api("/tools"),
          api("/knowledge"),
          api("/executions")
        ]);

      setAgents(Array.isArray(agentData) ? agentData : []);
      setWorkflows(Array.isArray(workflowData) ? workflowData : []);
      setTools(Array.isArray(toolData) ? toolData : []);
      setKnowledge(Array.isArray(knowledgeData) ? knowledgeData : []);
      setExecutions(Array.isArray(executionData) ? executionData : []);
      setApiStatus("Connected");
    } catch (err) {
      setApiStatus("Offline");
      setError(err instanceof Error ? err.message : "Unable to load workspace data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (notice) {
      const timer = setTimeout(() => setNotice(""), 3500);
      return () => clearTimeout(timer);
    }
  }, [notice]);

  const runAction = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Operation failed.");
    } finally {
      setBusy(false);
    }
  };

  const createAgent = async (event: FormEvent) => {
    event.preventDefault();
    await runAction(async () => {
      await api("/agents", {
        method: "POST",
        body: JSON.stringify({ name: agentName, instructions, model })
      });
      setAgentName("");
      setInstructions("");
      setModel("mock-model");
      setModal(null);
      setNotice("AI Agent created successfully.");
      await loadData(false);
    });
  };

  const updateAgent = async (agent: Entity) => {
    await runAction(async () => {
      const status = agent.status === "active" ? "paused" : "active";
      await api(`/agents/${encodeURIComponent(agent.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ status })
      });
      setNotice(`Agent ${status === "active" ? "resumed" : "paused"}.`);
      await loadData(false);
    });
  };

  const deleteAgent = async (agent: Entity) => {
    if (!window.confirm(`Delete agent "${agent.name}"? This cannot be undone.`)) return;
    await runAction(async () => {
      await api(`/agents/${encodeURIComponent(agent.id)}`, { method: "DELETE" });
      setNotice("Agent deleted.");
      await loadData(false);
    });
  };

  const createWorkflow = async (event: FormEvent) => {
    event.preventDefault();
    await runAction(async () => {
      const count = Math.min(50, Math.max(1, Number(workflowSteps) || 1));
      const steps = Array.from({ length: count }, (_, index) => ({
        id: `step-${index + 1}`,
        type: index === 0 ? "agent" : "action",
        name: index === 0 ? "Agent task" : `Workflow step ${index + 1}`
      }));

      await api("/workflows", {
        method: "POST",
        body: JSON.stringify({ name: workflowName, steps })
      });

      setWorkflowName("");
      setWorkflowSteps("1");
      setModal(null);
      setNotice("Workflow saved as draft.");
      await loadData(false);
    });
  };

  const createTool = async (event: FormEvent) => {
    event.preventDefault();
    await runAction(async () => {
      await api("/tools", {
        method: "POST",
        body: JSON.stringify({
          name: toolName,
          description: toolDescription,
          enabled: true
        })
      });
      setToolName("");
      setToolDescription("");
      setModal(null);
      setNotice("Tool registered successfully.");
      await loadData(false);
    });
  };

  const uploadKnowledge = async (event: FormEvent) => {
    event.preventDefault();
    if (!uploadFile) {
      setError("Choose a file first.");
      return;
    }

    await runAction(async () => {
      const form = new FormData();
      form.append("file", uploadFile);
      await api("/knowledge/upload", { method: "POST", body: form });
      setUploadFile(null);
      const input = document.getElementById("knowledge-file") as HTMLInputElement | null;
      if (input) input.value = "";
      setNotice("Knowledge file uploaded. Parsing/indexing is not implemented yet.");
      await loadData(false);
    });
  };

  const executeAgent = async (event: FormEvent) => {
    event.preventDefault();
    await runAction(async () => {
      const result = await api("/executions", {
        method: "POST",
        body: JSON.stringify({ agentId: selectedAgent, prompt })
      });
      setLatestExecution(result);
      setPrompt("");
      setModal(null);
      setNotice("Execution completed. Note: current backend uses mock inference.");
      await loadData(false);
      setActive("Executions");
    });
  };

  const filteredAgents = agents.filter(agent =>
    `${agent.name || ""} ${agent.instructions || ""}`.toLowerCase().includes(search.toLowerCase())
  );

  const activeAgents = agents.filter(agent => agent.status === "active").length;
  const todayExecutions = executions.filter(item => {
    if (!item.createdAt) return false;
    return new Date(item.createdAt).toDateString() === new Date().toDateString();
  }).length;

  const stats = [
    { label: "Total AI Agents", value: agents.length, detail: `${activeAgents} active agents`, icon: Bot },
    { label: "Active Workflows", value: workflows.filter(x => x.status !== "paused").length, detail: "Saved workflows", icon: Workflow },
    { label: "Knowledge Sources", value: knowledge.length, detail: "Uploaded files", icon: Database },
    { label: "Executions Today", value: todayExecutions, detail: `${executions.length} total executions`, icon: Activity }
  ];

  const card: React.CSSProperties = {
    background: "#fff", border: "1px solid #e8ebf2", borderRadius: 15,
    padding: 21, minWidth: 0
  };

  const button: React.CSSProperties = {
    border: 0, borderRadius: 9, padding: "10px 14px", fontWeight: 650,
    cursor: "pointer", display: "inline-flex", alignItems: "center",
    justifyContent: "center", gap: 8, fontSize: 13
  };

  const primary: React.CSSProperties = { ...button, background: "#5947dc", color: "#fff" };
  const secondary: React.CSSProperties = { ...button, background: "#f1f2f8", color: "#33364d" };

  const field: React.CSSProperties = {
    width: "100%", padding: "11px 12px", border: "1px solid #dfe2eb",
    borderRadius: 9, fontSize: 14, outlineColor: "#5947dc", background: "#fff"
  };

  const labelStyle: React.CSSProperties = {
    display: "block", fontWeight: 650, fontSize: 13, marginBottom: 7, color: "#38394b"
  };

  const panelTitle = (title: string, subtitle: string) => (
    <div style={{ marginBottom: 19 }}>
      <h2 style={{ margin: 0, fontSize: 17, color: "#202238" }}>{title}</h2>
      <p style={{ margin: "5px 0 0", color: "#85879a", fontSize: 12 }}>{subtitle}</p>
    </div>
  );

  const empty = (message: string) => (
    <div style={{ textAlign: "center", padding: "32px 12px", color: "#898b9d", fontSize: 13 }}>
      <Database size={25} style={{ marginBottom: 9, opacity: 0.5 }} />
      <div>{message}</div>
    </div>
  );

  const tableRow: React.CSSProperties = {
    display: "flex", alignItems: "center", gap: 12, padding: "13px 0",
    borderBottom: "1px solid #f0f1f5", minWidth: 0
  };

  const statusBadge = (status?: string) => {
    const active = status === "active" || status === "completed" || status === "enabled";
    return (
      <span style={{
        background: active ? "#e6f7ef" : "#fff4df",
        color: active ? "#168455" : "#a66b12",
        borderRadius: 20, padding: "5px 9px", fontSize: 11, fontWeight: 700,
        whiteSpace: "nowrap"
      }}>{status || "draft"}</span>
    );
  };

  const renderOverview = () => (
    <>
      <div className="welcome-row">
        <div>
          <p className="eyebrow">YOUR AI WORKSPACE</p>
          <h1>Workspace Overview <span style={{ color: "#7665eb" }}>Ã¢Å“Â¦</span></h1>
          <p className="subtitle">Monitor your agents, workflows, knowledge and executions.</p>
        </div>
        <button style={primary} onClick={() => setModal("agent")}><Plus size={17} /> Create AI Agent</button>
      </div>

      <div className="stats-grid">
        {stats.map(item => {
          const Icon = item.icon;
          return (
            <article className="stat-card" key={item.label}>
              <div className="stat-top"><span>{item.label}</span><Icon size={19} /></div>
              <strong>{loading ? "Ã¢â‚¬Â¦" : item.value}</strong>
              <p>{item.detail}</p>
            </article>
          );
        })}
      </div>

      <div className="section-grid">
        <section style={card}>
          {panelTitle("Recent AI Agents", "Live records from your workspace API")}
          {agents.slice(0, 5).length === 0 ? empty("No agents yet. Create your first AI agent.") :
            agents.slice(0, 5).map(agent => (
              <div style={tableRow} key={agent.id}>
                <div className="agent-avatar"><Bot size={19} /></div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <strong style={{ display: "block", fontSize: 13 }}>{agent.name}</strong>
                  <span style={{ color: "#898b9d", fontSize: 11 }}>{dateLabel(agent.createdAt)}</span>
                </div>
                {statusBadge(agent.status)}
              </div>
            ))}
          <button style={{ ...secondary, marginTop: 14 }} onClick={() => setActive("AI Agents")}>View all agents <ArrowUpRight size={14} /></button>
        </section>

        <section style={card}>
          {panelTitle("Recent Executions", "Execution records returned by the API")}
          {executions.slice(0, 5).length === 0 ? empty("No executions recorded yet.") :
            executions.slice(0, 5).map(item => (
              <div style={tableRow} key={item.id}>
                <div className="activity-icon green-bg"><CircleCheck size={16} /></div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <strong style={{ display: "block", fontSize: 12 }}>{item.agentName || "Agent execution"}</strong>
                  <span style={{ color: "#898b9d", fontSize: 11 }}>{dateLabel(item.createdAt)}</span>
                </div>
                {statusBadge(item.status)}
              </div>
            ))}
          <button style={{ ...secondary, marginTop: 14 }} onClick={() => setActive("Executions")}>View execution history <ArrowUpRight size={14} /></button>
        </section>
      </div>

      <section style={{ ...card, marginTop: 20 }}>
        {panelTitle("Workspace Resources", "Current resource counts")}
        <div className="quick-grid">
          {[
            ["AI Agents", agents.length, Bot],
            ["Workflows", workflows.length, Workflow],
            ["Tools", tools.length, Zap],
            ["Knowledge Files", knowledge.length, FileText]
          ].map(([name, count, Icon]: any) => (
            <button key={name} onClick={() => setActive(name === "Tools" ? "Tools Registry" : name === "Knowledge Files" ? "Knowledge" : name)}
              style={{ border: "1px solid #ececf3", borderRadius: 11, padding: 17, textAlign: "left", background: "#fafaff", cursor: "pointer" }}>
              <Icon size={20} color="#6250dc" />
              <strong style={{ display: "block", fontSize: 22, marginTop: 9 }}>{count}</strong>
              <span style={{ fontSize: 12, color: "#77798d" }}>{name}</span>
            </button>
          ))}
        </div>
      </section>
    </>
  );

  const renderAgents = () => (
    <section style={card}>
      <div className="module-heading">
        <div>{panelTitle("AI Agents", "Create and manage agents saved in your workspace.")}</div>
        <button style={primary} onClick={() => setModal("agent")}><Plus size={16} /> New Agent</button>
      </div>
      <div style={{ marginBottom: 17, maxWidth: 360 }}>
        <input style={field} placeholder="Search agents..." value={search} onChange={e => setSearch(e.target.value)} />
      </div>
      {filteredAgents.length === 0 ? empty("No matching agents found.") : filteredAgents.map(agent => (
        <div style={tableRow} key={agent.id}>
          <div className="agent-avatar"><Bot size={20} /></div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <strong style={{ display: "block", fontSize: 14 }}>{agent.name}</strong>
            <span style={{ color: "#85879a", fontSize: 12 }}>{agent.instructions}</span>
            <div style={{ color: "#a0a1ae", fontSize: 10, marginTop: 5 }}>Model: {agent.model || "mock-model"} Ã‚Â· {dateLabel(agent.createdAt)}</div>
          </div>
          {statusBadge(agent.status)}
          <button title={agent.status === "active" ? "Pause" : "Resume"} style={secondary} disabled={busy} onClick={() => void updateAgent(agent)}>
            {agent.status === "active" ? <Pause size={15} /> : <Play size={15} />}
          </button>
          <button title="Delete agent" style={{ ...button, background: "#fff0f0", color: "#c23b48" }} disabled={busy} onClick={() => void deleteAgent(agent)}>
            <Trash2 size={15} />
          </button>
        </div>
      ))}
    </section>
  );

  const renderWorkflows = () => (
    <section style={card}>
      <div className="module-heading">
        <div>{panelTitle("Workflow Builder", "Create structured workflow drafts with ordered steps.")}</div>
        <button style={primary} onClick={() => setModal("workflow")}><Plus size={16} /> Create Workflow</button>
      </div>
      {workflows.length === 0 ? empty("No workflows created yet.") : workflows.map(workflow => (
        <div style={tableRow} key={workflow.id}>
          <div className="agent-avatar"><Workflow size={19} /></div>
          <div style={{ flex: 1 }}>
            <strong style={{ display: "block", fontSize: 14 }}>{workflow.name}</strong>
            <span style={{ color: "#85879a", fontSize: 12 }}>{Array.isArray(workflow.steps) ? workflow.steps.length : 0} steps Ã‚Â· {dateLabel(workflow.createdAt)}</span>
          </div>
          {statusBadge(workflow.status)}
        </div>
      ))}
      <div style={{ background: "#f8f7ff", borderRadius: 10, padding: 14, marginTop: 18, color: "#69658b", fontSize: 12 }}>
        Workflow records are persisted as drafts. Workflow execution/orchestration is not implemented in this assessment stage.
      </div>
    </section>
  );

  const renderTools = () => (
    <section style={card}>
      <div className="module-heading">
        <div>{panelTitle("Tools Registry", "Register tools that agents may use in future integrations.")}</div>
        <button style={primary} onClick={() => setModal("tool")}><Plus size={16} /> Register Tool</button>
      </div>
      {tools.length === 0 ? empty("No tools registered yet.") : tools.map(tool => (
        <div style={tableRow} key={tool.id}>
          <div className="agent-avatar"><Zap size={19} /></div>
          <div style={{ flex: 1 }}>
            <strong style={{ display: "block", fontSize: 14 }}>{tool.name}</strong>
            <span style={{ color: "#85879a", fontSize: 12 }}>{tool.description}</span>
          </div>
          {statusBadge(tool.enabled === false ? "disabled" : "enabled")}
        </div>
      ))}
    </section>
  );

  const renderKnowledge = () => (
    <section style={card}>
      {panelTitle("Knowledge Sources", "Upload supported documents to your workspace.")}
      <form onSubmit={uploadKnowledge} style={{ border: "1px dashed #b9b4ed", background: "#faf9ff", borderRadius: 12, padding: 22, marginBottom: 23 }}>
        <Upload size={27} color="#6452d9" />
        <h3 style={{ margin: "10px 0 5px", fontSize: 15 }}>Upload a knowledge document</h3>
        <p style={{ color: "#85879a", fontSize: 12 }}>Supported formats: TXT, MD, PDF, CSV, JSON Ã‚Â· Maximum 10 MB</p>
        <input id="knowledge-file" type="file" accept=".txt,.md,.pdf,.csv,.json" onChange={e => setUploadFile(e.target.files?.[0] || null)} style={{ display: "block", margin: "15px 0" }} />
        <button style={primary} type="submit" disabled={busy || !uploadFile}><Upload size={15} /> Upload File</button>
      </form>
      {knowledge.length === 0 ? empty("No knowledge files uploaded.") : knowledge.map(item => (
        <div style={tableRow} key={item.id}>
          <div className="agent-avatar"><FileText size={19} /></div>
          <div style={{ flex: 1 }}>
            <strong style={{ display: "block", fontSize: 13 }}>{item.originalName || item.name || "Knowledge file"}</strong>
            <span style={{ color: "#85879a", fontSize: 11 }}>{item.mimeType || "File"} Ã‚Â· {Math.round((item.size || 0) / 1024)} KB Ã‚Â· {dateLabel(item.createdAt)}</span>
          </div>
          {statusBadge(item.status)}
        </div>
      ))}
      <p style={{ fontSize: 11, color: "#9a7a42", marginTop: 18 }}>Important: upload and file storage work; document parsing, chunking, embeddings and vector indexing are not implemented yet.</p>
    </section>
  );

  const renderExecutions = () => (
    <>
      <section style={card}>
        <div className="module-heading">
          <div>{panelTitle("Execution Center", "Run a prompt against an existing workspace agent.")}</div>
          <button style={primary} onClick={() => setModal("execution")} disabled={agents.length === 0}><Play size={15} /> New Execution</button>
        </div>
        {agents.length === 0 && <p style={{ color: "#a06c25", fontSize: 12 }}>Create an agent before starting an execution.</p>}
        {executions.length === 0 ? empty("No execution records yet.") : executions.map(item => (
          <button key={item.id} onClick={() => setLatestExecution(item)} style={{ ...tableRow, width: "100%", textAlign: "left", background: "transparent", borderTop: 0, borderLeft: 0, borderRight: 0, cursor: "pointer" }}>
            <div className="activity-icon green-bg"><Terminal size={17} /></div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <strong style={{ display: "block", fontSize: 13 }}>{item.agentName || "Agent execution"}</strong>
              <span style={{ color: "#85879a", fontSize: 11 }}>{(item.prompt || "").slice(0, 100)}</span>
            </div>
            {statusBadge(item.status)}
            <ChevronRight size={16} />
          </button>
        ))}
      </section>

      {latestExecution && (
        <section style={{ ...card, marginTop: 18 }}>
          <div className="module-heading">
            {panelTitle("Execution Result", latestExecution.agentName || "Agent execution")}
            <button style={secondary} onClick={() => setLatestExecution(null)}><X size={15} /> Close</button>
          </div>
          <p style={{ fontSize: 12, color: "#85879a" }}>Prompt</p>
          <pre className="output-box">{latestExecution.prompt || "No prompt recorded."}</pre>
          <p style={{ fontSize: 12, color: "#85879a" }}>Output</p>
          <pre className="output-box">{latestExecution.output || "No output recorded."}</pre>
          <p style={{ fontSize: 12, color: "#85879a" }}>Execution trace</p>
          {(latestExecution.trace || []).map((step: any, index: number) => (
            <div style={tableRow} key={index}>
              <CircleCheck size={16} color="#168455" />
              <span style={{ fontSize: 12 }}>{typeof step === "string" ? step : JSON.stringify(step)}</span>
            </div>
          ))}
          <p style={{ color: "#a06c25", fontSize: 11 }}>This environment currently returns mock inference output, not a real LLM response.</p>
        </section>
      )}
    </>
  );

  const renderSimpleModule = () => (
    <section style={card}>
      {panelTitle(active, "This workspace module is reserved for a later assessment.")}
      {empty("No operational backend module is connected here yet.")}
    </section>
  );

  const renderModal = () => {
    if (!modal) return null;
    const close = () => setModal(null);
    return (
      <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) close(); }}>
        <div className="modal-card">
          <div className="module-heading">
            <h2 style={{ margin: 0, fontSize: 18 }}>
              {modal === "agent" ? "Create AI Agent" :
                modal === "workflow" ? "Create Workflow" :
                modal === "tool" ? "Register Tool" : "Run Agent"}
            </h2>
            <button style={secondary} onClick={close}><X size={16} /></button>
          </div>

          {modal === "agent" && (
            <form onSubmit={createAgent}>
              <label style={labelStyle}>Agent name</label>
              <input style={field} required maxLength={100} value={agentName} onChange={e => setAgentName(e.target.value)} placeholder="Customer Support Agent" />
              <label style={{ ...labelStyle, marginTop: 16 }}>System instructions</label>
              <textarea style={{ ...field, minHeight: 125, resize: "vertical" }} required maxLength={10000} value={instructions} onChange={e => setInstructions(e.target.value)} placeholder="Describe what this agent should do..." />
              <label style={{ ...labelStyle, marginTop: 16 }}>Model identifier</label>
              <input style={field} value={model} onChange={e => setModel(e.target.value)} maxLength={100} />
              <button style={{ ...primary, width: "100%", marginTop: 20 }} disabled={busy}>Create Agent</button>
            </form>
          )}

          {modal === "workflow" && (
            <form onSubmit={createWorkflow}>
              <label style={labelStyle}>Workflow name</label>
              <input style={field} required maxLength={100} value={workflowName} onChange={e => setWorkflowName(e.target.value)} placeholder="Lead qualification workflow" />
              <label style={{ ...labelStyle, marginTop: 16 }}>Number of steps (1Ã¢â‚¬â€œ50)</label>
              <input style={field} type="number" min="1" max="50" value={workflowSteps} onChange={e => setWorkflowSteps(e.target.value)} />
              <button style={{ ...primary, width: "100%", marginTop: 20 }} disabled={busy}>Save Workflow Draft</button>
            </form>
          )}

          {modal === "tool" && (
            <form onSubmit={createTool}>
              <label style={labelStyle}>Tool name</label>
              <input style={field} required maxLength={100} value={toolName} onChange={e => setToolName(e.target.value)} placeholder="CRM Lookup" />
              <label style={{ ...labelStyle, marginTop: 16 }}>Description</label>
              <textarea style={{ ...field, minHeight: 100 }} maxLength={500} value={toolDescription} onChange={e => setToolDescription(e.target.value)} placeholder="Describe this tool's purpose..." />
              <button style={{ ...primary, width: "100%", marginTop: 20 }} disabled={busy}>Register Tool</button>
            </form>
          )}

          {modal === "execution" && (
            <form onSubmit={executeAgent}>
              <label style={labelStyle}>Select agent</label>
              <select style={field} required value={selectedAgent} onChange={e => setSelectedAgent(e.target.value)}>
                <option value="">Choose an agent</option>
                {agents.filter(x => x.status === "active").map(agent => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
              </select>
              <label style={{ ...labelStyle, marginTop: 16 }}>Prompt</label>
              <textarea style={{ ...field, minHeight: 130 }} required maxLength={10000} value={prompt} onChange={e => setPrompt(e.target.value)} placeholder="Enter the task for your agent..." />
              <button style={{ ...primary, width: "100%", marginTop: 20 }} disabled={busy || !selectedAgent}>Run Agent</button>
            </form>
          )}
        </div>
      </div>
    );
  };

  return (
    <main className="shell">
      <style jsx global>{`
        * { box-sizing: border-box; }
        body { margin: 0; background: #f6f7fb; color: #24253b; font-family: Arial, Helvetica, sans-serif; }
        button, input, textarea, select { font: inherit; }
        button:disabled { opacity: .55; cursor: not-allowed !important; }
        .shell { min-height: 100vh; display: flex; }
        .sidebar { width: 252px; background: #17172b; color: #fff; padding: 22px 15px; display: flex; flex-direction: column; flex-shrink: 0; }
        .brand { display: flex; align-items: center; gap: 11px; padding: 4px 8px 27px; }
        .brand-icon { width: 39px; height: 39px; background: #6552df; border-radius: 11px; display: grid; place-items: center; }
        .brand strong { display: block; font-size: 17px; letter-spacing: -.3px; }
        .brand span { display: block; color: #9b9bb7; font-size: 9px; letter-spacing: 1.7px; margin-top: 4px; }
        .workspace { display: flex; align-items: center; gap: 10px; padding: 12px 9px; border: 1px solid #34344c; border-radius: 10px; margin-bottom: 27px; }
        .workspace-avatar,.profile-avatar,.top-avatar { width: 34px; height: 34px; display: grid; place-items: center; border-radius: 9px; background: #5143a8; font-size: 11px; font-weight: 700; flex-shrink: 0; }
        .workspace strong,.profile strong { display: block; font-size: 11px; }
        .workspace span,.profile span { display: block; color: #aaaac0; font-size: 10px; margin-top: 4px; }
        .workspace .chevron { margin-left: auto; font-size: 17px; }
        .nav-heading { color: #777791; font-size: 9px; letter-spacing: 1.7px; padding-left: 10px; margin: 0 0 10px; }
        .sidebar nav { display: grid; gap: 5px; }
        .nav-item { border: 0; border-radius: 8px; background: transparent; color: #b9b9cc; padding: 11px 10px; display: flex; align-items: center; gap: 12px; cursor: pointer; text-align: left; font-size: 12px; }
        .nav-item:hover,.nav-item.active { background: #302c53; color: #fff; }
        .nav-item.active { box-shadow: inset 3px 0 #8878ff; }
        .sidebar-bottom { margin-top: auto; }
        .plan-card { padding: 14px; border-radius: 10px; background: #24233e; margin-bottom: 18px; }
        .plan-title { font-size: 12px; display: flex; gap: 7px; align-items: center; }
        .plan-progress { height: 5px; border-radius: 8px; background: #45435f; margin: 12px 0 8px; }
        .plan-progress span { display: block; width: 38%; height: 100%; border-radius: 8px; background: #8978ff; }
        .plan-card p { color: #a6a5bc; font-size: 10px; margin: 0; }
        .profile { border-top: 1px solid #38374e; padding: 16px 3px 0; display: flex; align-items: center; gap: 10px; }
        .profile > svg { margin-left: auto; color: #a7a6bc; }
        .main-area { min-width: 0; flex: 1; }
        .topbar { height: 68px; background: white; border-bottom: 1px solid #ececf2; padding: 0 30px; display: flex; justify-content: space-between; align-items: center; }
        .breadcrumb { font-size: 12px; color: #77798e; }
        .breadcrumb span { margin: 0 8px; color: #c0c1cc; }
        .top-actions { display: flex; align-items: center; gap: 16px; }
        .api-status { display: flex; align-items: center; gap: 7px; font-size: 11px; color: #a16a27; }
        .api-status span { width: 7px; height: 7px; border-radius: 50%; background: #e4a33f; }
        .api-status.online { color: #168455; }
        .api-status.online span { background: #1fa56c; }
        .icon-button { border: 0; background: transparent; color: #77798d; cursor: pointer; }
        .top-avatar { background: #eeeaff; color: #5746c9; }
        .content { max-width: 1500px; margin: auto; padding: 30px; }
        .welcome-row,.module-heading { display: flex; justify-content: space-between; align-items: center; gap: 15px; }
        .eyebrow { color: #7464db; font-size: 10px; font-weight: 700; letter-spacing: 1.5px; margin: 0 0 9px; }
        h1 { font-size: 27px; letter-spacing: -.8px; margin: 0; color: #24253b; }
        .subtitle { color: #85879a; font-size: 12px; margin: 8px 0 0; }
        .stats-grid { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 15px; margin: 25px 0 19px; }
        .stat-card { background: white; border: 1px solid #e9eaf1; border-radius: 13px; padding: 18px; }
        .stat-top { display: flex; justify-content: space-between; color: #818398; font-size: 11px; gap: 6px; }
        .stat-top svg { color: #7869dc; }
        .stat-card > strong { display: block; font-size: 27px; margin-top: 13px; color: #26263c; }
        .stat-card p { margin: 5px 0 0; color: #999aaa; font-size: 10px; }
        .section-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 17px; }
        .agent-avatar { width: 37px; height: 37px; display: grid; place-items: center; background: #f0edff; color: #6654d8; border-radius: 10px; flex-shrink: 0; }
        .activity-icon { width: 31px; height: 31px; display: grid; place-items: center; border-radius: 9px; flex-shrink: 0; }
        .green-bg { background: #e6f7ef; color: #168455; }
        .blue-bg { background: #e9f2ff; color: #3879ca; }
        .purple-bg { background: #f0edff; color: #6755d7; }
        .quick-grid { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 12px; }
        .output-box { white-space: pre-wrap; overflow-wrap: anywhere; background: #17172b; color: #e5e5f3; padding: 14px; border-radius: 9px; font-size: 12px; line-height: 1.6; }
        .modal-backdrop { position: fixed; inset: 0; z-index: 20; background: #10102099; display: grid; place-items: center; padding: 18px; }
        .modal-card { width: min(100%,510px); max-height: 90vh; overflow: auto; background: white; padding: 23px; border-radius: 15px; box-shadow: 0 20px 70px #0003; }
        .modal-card form { margin-top: 23px; }
        .content footer { color: #a0a1b0; font-size: 10px; text-align: center; padding: 30px 0 5px; }
        @media(max-width:1000px) { .sidebar { width: 215px; } .content { padding: 22px; } .stats-grid { grid-template-columns: repeat(2,minmax(0,1fr)); } .quick-grid { grid-template-columns: repeat(2,minmax(0,1fr)); } }
        @media(max-width:700px) { .shell { display: block; } .sidebar { width: 100%; padding: 12px; } .sidebar-bottom,.workspace,.nav-heading { display: none; } .brand { padding: 3px 7px 12px; } .sidebar nav { display: flex; overflow-x: auto; } .nav-item { white-space: nowrap; padding: 9px; } .topbar { height: 55px; padding: 0 15px; } .top-actions { gap: 10px; } .content { padding: 17px 13px; } .welcome-row { align-items: flex-start; flex-direction: column; } h1 { font-size: 23px; } .stats-grid { gap: 9px; } .stat-card { padding: 13px; } .section-grid { grid-template-columns: 1fr; } .module-heading { align-items: flex-start; flex-direction: column; } }
      `}</style>

      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon"><Bot size={23} /></div>
          <div><strong>AgentSphere</strong><span>AI WORKSPACE</span></div>
        </div>

        <div className="workspace">
          <div className="workspace-avatar">AS</div>
          <div><strong>Demo Workspace</strong><span>{WORKSPACE}</span></div>
          <span className="chevron">Ã¢Å’â€ž</span>
        </div>

        <p className="nav-heading">WORKSPACE</p>
        <nav>
          {navigation.map(item => {
            const Icon = item.icon;
            return (
              <button key={item.label} onClick={() => { setActive(item.label); setMobileMenu(false); }}
                className={`nav-item ${active === item.label ? "active" : ""}`}>
                <Icon size={17} /><span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="plan-card">
            <div className="plan-title"><Zap size={15} /> Starter Plan</div>
            <div className="plan-progress"><span /></div>
            <p>Usage preview Ã‚Â· Demo environment</p>
          </div>
          <div className="profile">
            <div className="profile-avatar">AD</div>
            <div><strong>Workspace Admin</strong><span>Demo role</span></div>
            <Settings size={17} />
          </div>
        </div>
      </aside>

      <section className="main-area">
        <header className="topbar">
          <div className="breadcrumb">Workspace <span>/</span> {active}</div>
          <div className="top-actions">
            <div className={`api-status ${apiStatus === "Connected" ? "online" : ""}`}>
              <span /> API {apiStatus}
            </div>
            <button className="icon-button" aria-label="Refresh" onClick={() => void loadData()}><RefreshCw size={17} /></button>
            <button className="icon-button" aria-label="Notifications"><Bell size={18} /></button>
            <div className="top-avatar">AD</div>
          </div>
        </header>

        <div className="content">
          {error && (
            <div style={{ background: "#fff0f0", color: "#b52e3b", padding: 12, borderRadius: 9, marginBottom: 17, fontSize: 12, display: "flex", gap: 8 }}>
              <AlertCircle size={16} /> {error}
              <button style={{ marginLeft: "auto", border: 0, background: "transparent", cursor: "pointer" }} onClick={() => setError("")}><X size={15} /></button>
            </div>
          )}

          {notice && (
            <div style={{ background: "#e9f8f0", color: "#167849", padding: 12, borderRadius: 9, marginBottom: 17, fontSize: 12 }}>
              <CircleCheck size={15} style={{ verticalAlign: "middle", marginRight: 7 }} />{notice}
            </div>
          )}

          {loading && <div style={{ color: "#77798d", fontSize: 12, marginBottom: 13 }}>Loading workspace records from APIÃ¢â‚¬Â¦</div>}

          {active === "Overview" && renderOverview()}
          {active === "AI Agents" && renderAgents()}
          {active === "Workflows" && renderWorkflows()}
          {active === "Knowledge" && renderKnowledge()}
          {active === "Tools Registry" && renderTools()}
          {active === "Executions" && renderExecutions()}
          {!["Overview", "AI Agents", "Workflows", "Knowledge", "Tools Registry", "Executions"].includes(active) && renderSimpleModule()}

          <footer>AgentSphere Ã‚Â© 2026 Ã‚Â· Assessment 01 Ã‚Â· Workspace data loaded through API</footer>
        </div>
      </section>

      {renderModal()}
    </main>
  );
}

