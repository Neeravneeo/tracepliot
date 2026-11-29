import React, { useState, useEffect, useCallback } from 'react';
import { Check, Copy, RefreshCw, Radio, Terminal, Plus, Server } from 'lucide-react';
import { fetchApi } from '../api';
import { useAppContext } from '../context/AppContext';
import './projects.css';

const badgeForState = (state?: string) => {
  switch (state) {
    case 'connected':
      return { label: 'CONNECTED', color: 'var(--success)', bg: 'rgba(16, 185, 129, 0.14)' };
    case 'delayed':
      return { label: 'DELAYED', color: 'var(--warning)', bg: 'rgba(245, 158, 11, 0.14)' };
    case 'offline':
      return { label: 'OFFLINE', color: 'var(--danger)', bg: 'rgba(239, 68, 68, 0.14)' };
    default:
      return { label: 'AWAITING SDK', color: 'var(--text-muted)', bg: 'rgba(145, 148, 161, 0.14)' };
  }
};

export const Projects = () => {
  const { projects, currentProjectId, setCurrentProjectId, refreshProjects } = useAppContext();
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [newProjectName, setNewProjectName] = useState('');
  const [newEnvironments, setNewEnvironments] = useState('production, staging, development');
  const [newApiKey, setNewApiKey] = useState<string | null>(null);
  const [pkgManager, setPkgManager] = useState<'npm' | 'pnpm' | 'yarn'>('npm');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [verifyProjectId, setVerifyProjectId] = useState<string | null>(null);
  const [verifyServices, setVerifyServices] = useState<any[]>([]);
  const [verifyLoading, setVerifyLoading] = useState(false);

  const loadProjects = useCallback(async () => {
    try {
      await refreshProjects();
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [refreshProjects]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  const loadVerificationServices = useCallback(async (projectId: string) => {
    setVerifyLoading(true);
    try {
      const res = await fetchApi(`/projects/${projectId}/services`);
      setVerifyServices(Array.isArray(res?.data) ? res.data : []);
    } catch (err) {
      console.error('Failed to load verification services:', err);
      setVerifyServices([]);
    } finally {
      setVerifyLoading(false);
    }
  }, []);

  useEffect(() => {
    const activeVerifyId = verifyProjectId || currentProjectId;
    if (!activeVerifyId) return;
    loadVerificationServices(activeVerifyId);
    const timer = setInterval(() => loadVerificationServices(activeVerifyId), 4000);
    return () => clearInterval(timer);
  }, [verifyProjectId, currentProjectId, loadVerificationServices]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectName.trim()) return;
    setCreating(true);
    setCreateError(null);
    try {
      const envList = newEnvironments
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetchApi('/projects', {
        method: 'POST',
        body: JSON.stringify({
          name: newProjectName.trim(),
          environments: envList.length > 0 ? envList : ['production', 'staging', 'development']
        })
      });
      setNewApiKey(res.initialApiKey);
      setNewProjectName('');
      await refreshProjects();
      if (res.project?.id) {
        setCurrentProjectId(res.project.id);
        setVerifyProjectId(res.project.id);
      }
    } catch (err: any) {
      setCreateError(err.message || 'Failed to create project');
    } finally {
      setCreating(false);
    }
  };

  const copyText = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const activeProject = projects.find((p) => p.id === (verifyProjectId || currentProjectId)) || projects[0] || null;
  const apiBase =
    (import.meta as any).env?.VITE_API_URL?.replace(/\/api\/v1\/?$/, '') ||
    (import.meta.env.DEV ? 'http://localhost:4000' : window.location.origin);

  const installCmd =
    pkgManager === 'npm'
      ? 'npm install @neeravgoyal/tracepilot-sdk'
      : pkgManager === 'pnpm'
        ? 'pnpm add @neeravgoyal/tracepilot-sdk'
        : 'yarn add @neeravgoyal/tracepilot-sdk';

  const snippet = `import { init, captureException } from '@neeravgoyal/tracepilot-sdk';

init({
  apiKey: process.env.TRACEPILOT_API_KEY || '',
  endpoint: '${apiBase}',
  serviceName: '${(activeProject?.name || 'my-service').toLowerCase().replace(/[^a-z0-9-]+/g, '-')}',
  environment: 'production'
});`;

  if (loading && projects.length === 0) {
    return <div style={{ padding: 40, color: 'var(--text-primary)' }}>Loading projects...</div>;
  }

  return (
    <div className="projects-page">
      <header className="page-header projects-head">
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>Projects & SDK Onboarding</h1>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
            Create projects, install the SDK, and verify that your services are connected.
          </p>
        </div>
      </header>

      {/* Onboarding Wizard when a new project/key was just created */}
      {newApiKey && (
        <div
          style={{
            padding: 20,
            background: 'rgba(16, 185, 129, 0.08)',
            border: '1px solid rgba(16, 185, 129, 0.5)',
            borderRadius: 12,
            marginBottom: 24,
            color: 'var(--text-primary)'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <h3 style={{ margin: 0, color: 'var(--success)', fontSize: 15 }}>
              Step 1/3: Project Created — Save Your One-Time SDK Ingestion Key
            </h3>
            <button
              onClick={() => setNewApiKey(null)}
              style={{
                background: 'none',
                border: '1px solid var(--border)',
                color: 'var(--text-muted)',
                padding: '4px 10px',
                borderRadius: 6,
                cursor: 'pointer',
                fontSize: 12
              }}
            >
              Dismiss
            </button>
          </div>
          <p style={{ margin: '0 0 12px 0', fontSize: 12, color: 'var(--text-secondary)' }}>
            Copy this credential now. TracePilot stores only an HMAC verifier and will never display this raw key again.
          </p>
          <div className="project-copy-row" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <code
              style={{
                flex: 1,
                background: 'var(--surface-elevated)',
                padding: '10px 12px',
                borderRadius: 6,
                border: '1px solid var(--border)',
                wordBreak: 'break-all',
                fontSize: 12
              }}
            >
              {newApiKey}
            </code>
            <button
              onClick={() => copyText('wizard-key', newApiKey)}
              style={{
                background: 'var(--action)',
                color: '#fff',
                border: 'none',
                padding: '9px 14px',
                borderRadius: 6,
                fontWeight: 600,
                fontSize: 12,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 6
              }}
            >
              {copiedId === 'wizard-key' ? <Check size={14} /> : <Copy size={14} />}
              {copiedId === 'wizard-key' ? 'Copied' : 'Copy Key'}
            </button>
          </div>
        </div>
      )}

      <div className="projects-bento">
        {/* Project Cards List */}
        <section className="tp-card project-panel project-panel-list" aria-labelledby="project-list-title">
          <div className="tp-card-header">
            <div className="tp-card-title">
              <Server size={14} style={{ color: 'var(--accent-gold)' }} />
              <h2 id="project-list-title">Your projects <span className="project-count">{projects.length}</span></h2>
            </div>
            <button className="tp-card-link" onClick={loadProjects}>
              <RefreshCw size={12} />
              <span>Refresh</span>
            </button>
          </div>

          {projects.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: 13, padding: '16px 0' }}>
              Create your first project to generate an SDK ingestion key.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {projects.map((p) => {
                const state = p.connectionState || 'awaiting';
                const badge = badgeForState(state);
                const isActive = currentProjectId === p.id;
                return (
                  <div
                    key={p.id}
                    className="project-tile"
                    data-selected={isActive}
                    style={{
                      padding: 14,
                      border: `1px solid ${isActive ? 'var(--accent-primary)' : 'var(--border)'}`,
                      borderRadius: 10,
                      background: 'var(--surface-elevated)'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                      <div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                          <span style={{ color: 'var(--text-primary)', fontWeight: 600, fontSize: 14 }}>{p.name}</span>
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: 9999,
                              color: badge.color,
                              background: badge.bg
                            }}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <div style={{ color: 'var(--text-muted)', fontSize: 11, fontFamily: 'var(--font-mono)', marginTop: 3 }}>
                          {p.id}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          onClick={() => {
                            setCurrentProjectId(p.id);
                            setVerifyProjectId(p.id);
                          }}
                          style={{
                            background: isActive ? 'var(--accent-primary)' : 'transparent',
                            color: isActive ? 'var(--surface)' : 'var(--text-secondary)',
                            border: `1px solid ${isActive ? 'var(--accent-primary)' : 'var(--border)'}`,
                            padding: '5px 10px',
                            borderRadius: 6,
                            fontSize: 11,
                            fontWeight: 600,
                            cursor: 'pointer'
                          }}
                        >
                          {isActive ? 'Selected' : 'Select'}
                        </button>
                      </div>
                    </div>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 82px), 1fr))',
                        gap: 8,
                        marginTop: 12,
                        paddingTop: 10,
                        borderTop: '1px solid var(--border)',
                        fontSize: 11
                      }}
                    >
                      <div>
                        <div style={{ color: 'var(--text-muted)' }}>Services</div>
                        <div style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{p.serviceCount ?? 0}</div>
                      </div>
                      <div>
                        <div style={{ color: 'var(--text-muted)' }}>Instances</div>
                        <div style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                          {p.connectedInstances ?? 0}/{p.instanceCount ?? 0}
                        </div>
                      </div>
                      <div>
                        <div style={{ color: 'var(--text-muted)' }}>Open Incidents</div>
                        <div style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{p.openIncidents ?? 0}</div>
                      </div>
                      <div>
                        <div style={{ color: 'var(--text-muted)' }}>Active Keys</div>
                        <div style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', fontSize: 11 }}>
                          {p.activeKeyCount ?? 0}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Create New Project Form */}
        <section className="tp-card project-panel project-panel-create" aria-labelledby="project-create-title">
          <div className="tp-card-header">
            <div className="tp-card-title">
              <Plus size={14} style={{ color: 'var(--accent-gold)' }} />
              <h2 id="project-create-title">Create a project</h2>
            </div>
          </div>

          {createError && (
            <div role="alert" style={{ color: 'var(--danger)', fontSize: 12, marginBottom: 12 }}>{createError}</div>
          )}

          <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label htmlFor="new-project-name" style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>Project name</label>
              <input
                type="text"
                id="new-project-name"
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                placeholder="e.g. Payments Platform"
                required
                style={{
                  width: '100%',
                  background: 'var(--surface-elevated)',
                  border: '1px solid var(--border)',
                  color: 'var(--text-primary)',
                  padding: '9px 12px',
                  borderRadius: 8,
                  fontSize: 13
                }}
              />
            </div>

            <div>
              <label htmlFor="new-project-environments" style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>
                Environments (comma-separated)
              </label>
              <input
                type="text"
                id="new-project-environments"
                value={newEnvironments}
                onChange={(e) => setNewEnvironments(e.target.value)}
                style={{
                  width: '100%',
                  background: 'var(--surface-elevated)',
                  border: '1px solid var(--border)',
                  color: 'var(--text-primary)',
                  padding: '9px 12px',
                  borderRadius: 8,
                  fontSize: 12,
                  fontFamily: 'var(--font-mono)'
                }}
              />
            </div>

            <button
              disabled={creating}
              type="submit"
              style={{
                background: 'var(--action)',
                color: '#fff',
                border: 'none',
                padding: '10px 16px',
                borderRadius: 8,
                fontWeight: 600,
                fontSize: 13,
                cursor: creating ? 'not-allowed' : 'pointer'
              }}
            >
              {creating ? 'Creating Project...' : 'Create Project & Generate SDK Key'}
            </button>
          </form>
        </section>

        {activeProject && (
          <>
            {/* SDK installation */}
            <section className="tp-card project-panel project-panel-sdk" aria-labelledby="project-sdk-title">
              <div className="tp-card-header">
                <div className="tp-card-title">
                  <Terminal size={14} style={{ color: 'var(--accent-gold)' }} />
                  <h2 id="project-sdk-title">SDK installation</h2>
                </div>
                <div className="project-package-switch" role="group" aria-label="Package manager">
                  {(['npm', 'pnpm', 'yarn'] as const).map((pm) => (
                    <button
                      key={pm}
                      onClick={() => setPkgManager(pm)}
                      aria-pressed={pkgManager === pm}
                      style={{
                        padding: '2px 8px',
                        borderRadius: 4,
                        border: '1px solid var(--border)',
                        background: pkgManager === pm ? 'var(--accent-primary)' : 'var(--surface-elevated)',
                        color: pkgManager === pm ? 'var(--surface)' : 'var(--text-muted)',
                        fontSize: 11,
                        cursor: 'pointer'
                      }}
                    >
                      {pm}
                    </button>
                  ))}
                </div>
              </div>

              <p className="project-sdk-name">{activeProject.name}</p>
              <div className="project-copy-row" style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                <code
                  style={{
                    flex: 1,
                    background: 'var(--surface-elevated)',
                    border: '1px solid var(--border)',
                    padding: '8px 12px',
                    borderRadius: 6,
                    fontSize: 12,
                    color: 'var(--accent-primary)'
                  }}
                >
                  {installCmd}
                </code>
                <button
                  onClick={() => copyText('install-cmd', installCmd)}
                  style={{
                    background: 'var(--surface-elevated)',
                    border: '1px solid var(--border)',
                    color: 'var(--text-secondary)',
                    padding: '7px 10px',
                    borderRadius: 6,
                    cursor: 'pointer',
                    fontSize: 11
                  }}
                >
                  {copiedId === 'install-cmd' ? 'Copied' : 'Copy'}
                </button>
              </div>

              <pre
                style={{
                  background: 'var(--surface-elevated)',
                  border: '1px solid var(--border)',
                  padding: 12,
                  borderRadius: 8,
                  fontSize: 11,
                  color: 'var(--text-secondary)',
                  fontFamily: 'var(--font-mono)',
                  overflowX: 'auto',
                  margin: '0 0 10px 0'
                }}
              >
                {snippet}
              </pre>
              <button
                onClick={() => copyText('sdk-snippet', snippet)}
                style={{
                  background: 'var(--surface-elevated)',
                  border: '1px solid var(--border)',
                  color: 'var(--text-secondary)',
                  padding: '6px 12px',
                  borderRadius: 6,
                  cursor: 'pointer',
                  fontSize: 11
                }}
              >
                {copiedId === 'sdk-snippet' ? 'Snippet Copied' : 'Copy Initialization Snippet'}
              </button>
            </section>

            {/* Live connection verification */}
            <section className="tp-card project-panel project-panel-verify" aria-labelledby="project-verify-title">
              <div className="tp-card-header">
                <div className="tp-card-title">
                  <Radio size={14} style={{ color: 'var(--success)' }} />
                  <h2 id="project-verify-title">Connection verification</h2>
                </div>
                <button
                  className="tp-card-link"
                  onClick={() => loadVerificationServices(activeProject.id)}
                  disabled={verifyLoading}
                >
                  <RefreshCw size={12} />
                  <span>{verifyLoading ? 'Checking...' : 'Check Connection'}</span>
                </button>
              </div>

              {verifyServices.length === 0 ? (
                <div
                  style={{
                    padding: 18,
                    borderRadius: 8,
                    border: '1px dashed var(--border)',
                    color: 'var(--text-muted)',
                    fontSize: 12,
                    lineHeight: 1.5
                  }}
                >
                  <strong style={{ color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                    Awaiting initial SDK registration...
                  </strong>
                  Once your application calls <code>init(...)</code> with a valid SDK key, the service and process instance appear here automatically without needing any error event.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {verifyServices.map((svc) => {
                    const st = badgeForState(svc.connectionState);
                    return (
                      <div
                        key={svc.id}
                        style={{
                          padding: 12,
                          borderRadius: 8,
                          background: 'var(--surface-elevated)',
                          border: '1px solid var(--border)'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div style={{ color: 'var(--text-primary)', fontWeight: 600, fontSize: 13 }}>
                            {svc.name}{' '}
                            <span style={{ color: 'var(--text-muted)', fontWeight: 400, fontSize: 11 }}>({svc.environment})</span>
                          </div>
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: 9999,
                              color: st.color,
                              background: st.bg
                            }}
                          >
                            {st.label}
                          </span>
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>
                          Instances: {svc.connectedInstances}/{svc.totalInstances} connected • Health:{' '}
                          <span style={{ color: 'var(--text-secondary)' }}>{svc.applicationHealth}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
};

export default Projects;
