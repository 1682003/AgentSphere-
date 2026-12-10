"use client";

import { useEffect, useState } from "react";
import {
  Bot, Workflow, Database, Activity, ShieldCheck,
  Settings, LayoutDashboard, Users, KeyRound,
  Search, Bell, Plus, ArrowUpRight, Zap,
  FileText, CircleCheck, Clock3
} from "lucide-react";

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
];

const stats = [
  { label: "Total Agents", value: "12", detail: "Configured agents", icon: Bot },
  { label: "Active Workflows", value: "08", detail: "Ready to execute", icon: Workflow },
  { label: "Knowledge Sources", value: "24", detail: "Indexed documents", icon: Database },
  { label: "Executions Today", value: "1,284", detail: "Demo activity", icon: Activity }
];

export default function Dashboard() {
  const [active, setActive] = useState("Overview");
  const [apiStatus, setApiStatus] = useState("Checking");

  useEffect(() => {
    fetch(process.env.NEXT_PUBLIC_API_URL || "http://localhost:4401/api/v1/health")
      .then((response) => {
        if (!response.ok) throw new Error("API unavailable");
        return response.json();
      })
      .then(() => setApiStatus("Connected"))
      .catch(() => setApiStatus("Offline"));
  }, []);

  return (
    <main className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon"><Bot size={23} /></div>
          <div><strong>AgentSphere</strong><span>AI WORKSPACE</span></div>
        </div>

        <div className="workspace">
          <div className="workspace-avatar">AC</div>
          <div><strong>Acme Corporation</strong><span>Demo workspace</span></div>
          <span className="chevron">⌄</span>
        </div>

        <p className="nav-heading">WORKSPACE</p>
        <nav>
          {navigation.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                onClick={() => setActive(item.label)}
                className={`nav-item ${active === item.label ? "active" : ""}`}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="plan-card">
            <div className="plan-title"><Zap size={15} /> Starter Plan</div>
            <div className="plan-progress"><span /></div>
            <p>Usage dashboard preview</p>
          </div>
          <div className="profile">
            <div className="profile-avatar">AM</div>
            <div><strong>Admin Member</strong><span>Organization Owner</span></div>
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
            <button className="icon-button" aria-label="Search"><Search size={19} /></button>
            <button className="icon-button" aria-label="Notifications"><Bell size={19} /></button>
            <div className="top-avatar">AM</div>
          </div>
        </header>

        <div className="content">
          <div className="welcome-row">
            <div>
              <p className="eyebrow">MONDAY, YOUR AI WORKSPACE</p>
              <h1>Good morning, Admin <span>✦</span></h1>
              <p className="subtitle">Build, manage and monitor your AI agents from one place.</p>
            </div>
            <button className="primary-button"><Plus size={18} /> Create AI Agent</button>
          </div>

          <div className="stats-grid">
            {stats.map((stat) => {
              const Icon = stat.icon;
              return (
                <article className="stat-card" key={stat.label}>
                  <div className="stat-top"><span>{stat.label}</span><Icon size={19} /></div>
                  <strong>{stat.value}</strong>
                  <p>{stat.detail}</p>
                </article>
              );
            })}
          </div>

          <div className="section-grid">
            <section className="panel agents-panel">
              <div className="panel-heading">
                <div><h2>Recent AI Agents</h2><p>Your configured AI assistants</p></div>
                <button className="text-button">View all <ArrowUpRight size={15} /></button>
              </div>
              {[
                ["Customer Support Agent", "Handles customer queries", "Active", "CS"],
                ["Research Assistant", "Research and summarize content", "Active", "RA"],
                ["Invoice Processing Agent", "Extracts invoice information", "Draft", "IP"]
              ].map((agent) => (
                <div className="agent-row" key={agent[0]}>
                  <div className="agent-avatar"><Bot size={20} /></div>
                  <div className="agent-info"><strong>{agent[0]}</strong><span>{agent[1]}</span></div>
                  <span className={`badge ${agent[2] === "Active" ? "green" : "amber"}`}>{agent[2]}</span>
                </div>
              ))}
            </section>

            <section className="panel activity-panel">
              <div className="panel-heading">
                <div><h2>Platform Activity</h2><p>Recent workspace events</p></div>
                <Activity size={19} />
              </div>
              <div className="activity-item">
                <div className="activity-icon green-bg"><CircleCheck size={17} /></div>
                <div><strong>Agent execution completed</strong><span>Customer Support Agent · Demo event</span></div>
                <Clock3 size={14} />
              </div>
              <div className="activity-item">
                <div className="activity-icon blue-bg"><FileText size={17} /></div>
                <div><strong>Knowledge source added</strong><span>Product documentation · Demo event</span></div>
                <Clock3 size={14} />
              </div>
              <div className="activity-item">
                <div className="activity-icon purple-bg"><Workflow size={17} /></div>
                <div><strong>Workflow updated</strong><span>Lead qualification · Demo event</span></div>
                <Clock3 size={14} />
              </div>
            </section>
          </div>

          <section className="panel lower-panel">
            <div className="panel-heading">
              <div><h2>{active === "Overview" ? "Getting Started" : active}</h2><p>AgentSphere workspace module</p></div>
            </div>
            <div className="quick-grid">
              <div><Bot /><strong>Build an agent</strong><span>Configure instructions and capabilities.</span></div>
              <div><Database /><strong>Connect knowledge</strong><span>Prepare documents for retrieval.</span></div>
              <div><Workflow /><strong>Automate workflows</strong><span>Connect steps and approval rules.</span></div>
              <div><ShieldCheck /><strong>Control access</strong><span>Manage permissions and safeguards.</span></div>
            </div>
          </section>

          <footer>AgentSphere © 2026 · Multi-tenant AI workspace</footer>
        </div>
      </section>
    </main>
  );
}
