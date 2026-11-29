import { useState, useEffect, useCallback } from 'react';
import { Key, Users, Copy, Check, Trash2, Plus, Cpu, Code2, RotateCw, ShieldAlert } from 'lucide-react';
import { fetchApi } from '../api';
import { useAppContext } from '../context/AppContext';

interface ApiKeyItem {
  id: string;
  publicId?: string;
  maskedKey?: string;
  name: string;
  keyType?: 'sdk' | 'source';
  scopes?: string[];
  allowedEnvironment?: string | null;
  expiresAt?: string | null;
  lastUsedAt?: string | null;
  createdAt: string;
  revokedAt?: string | null;
}

interface CredentialAuditItem {
  id: string;
  action: string;
  actorUserId?: string | null;
  keyPublicId?: string | null;
  metadata?: Record<string, any>;
  createdAt: string;
}

interface MemberItem {
  id: string;
  email: string;
  role: 'owner' | 'admin' | 'member';
  createdAt: string;
}

export default function Settings() {
  const { currentProjectId, currentProject, refreshProjects } = useAppContext();
  const [projectName, setProjectName] = useState('');
  const [environments, setEnvironments] = useState<string[]>(['production', 'staging', 'development']);
  const [retentionDays, setRetentionDays] = useState(30);
  const [loadingProject, setLoadingProject] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // API Keys state
  const [apiKeys, setApiKeys] = useState<ApiKeyItem[]>([]);
  const [audits, setAudits] = useState<CredentialAuditItem[]>([]);
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyType, setNewKeyType] = useState<'sdk' | 'source'>('sdk');
  const [newKeyEnv, setNewKeyEnv] = useState('');
  const [newKeyExpiryDays, setNewKeyExpiryDays] = useState<string>('');
  const [newlyCreatedKey, setNewlyCreatedKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [isCreatingKey, setIsCreatingKey] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);

  // Members state
  const [members, setMembers] = useState<MemberItem[]>([]);
  const [newMemberEmail, setNewMemberEmail] = useState('');
  const [newMemberRole, setNewMemberRole] = useState<'owner' | 'admin' | 'member'>('member');
  const [isAddingMember, setIsAddingMember] = useState(false);
  const [memberError, setMemberError] = useState<string | null>(null);

  // Project update state
  const [isSavingProject, setIsSavingProject] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // RAG / Onboarding status
  const [onboarding, setOnboarding] = useState<any>(null);
  const [selectedPkgManager, setSelectedPkgManager] = useState<'npm' | 'pnpm' | 'yarn'>('npm');

  const loadData = useCallback(async () => {
    if (!currentProjectId) {
      setLoadingProject(false);
      return;
    }
    setLoadingProject(true);
    setLoadError(null);
    try {
      const [keysRes, memRes, onbRes] = await Promise.all([
        fetchApi(`/projects/${currentProjectId}/keys`).catch((err) => ({ __err: err })),
        fetchApi(`/projects/${currentProjectId}/members`).catch(() => null),
        fetchApi(`/projects/${currentProjectId}/onboarding`).catch(() => null)
      ]);

      if (currentProject) {
        setProjectName(currentProject.name);
        if (Array.isArray(currentProject.environments)) setEnvironments(currentProject.environments);
        if (currentProject.retentionDays) setRetentionDays(currentProject.retentionDays);
      }

      if (keysRes && !keysRes.__err) {
        setApiKeys(Array.isArray(keysRes.data) ? keysRes.data : []);
        setAudits(Array.isArray(keysRes.audits) ? keysRes.audits : []);
      } else if (keysRes?.__err) {
        setKeyError(keysRes.__err.message || 'Unable to load API keys');
      }

      setMembers(Array.isArray(memRes?.data) ? memRes.data : []);
      if (onbRes?.data) {
        setOnboarding(onbRes.data);
        if (!currentProject && onbRes.data.name) setProjectName(onbRes.data.name);
      }
    } catch (err: any) {
      setLoadError(err.message || 'Failed to load project settings');
    } finally {
      setLoadingProject(false);
    }
  }, [currentProjectId, currentProject]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleSaveProject() {
    if (!currentProjectId) return;
    setIsSavingProject(true);
    setSaveSuccess(false);
    try {
      await fetchApi(`/projects/${currentProjectId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: projectName,
          environments,
          retentionDays
        })
      });
      await refreshProjects();
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err: any) {
      setLoadError(err.message || 'Failed to save project settings');
    } finally {
      setIsSavingProject(false);
    }
  }

  async function handleCreateKey() {
    if (!currentProjectId || !newKeyName.trim()) return;
    setIsCreatingKey(true);
    setKeyError(null);
    try {
      const payload: Record<string, any> = {
        name: newKeyName.trim(),
        keyType: newKeyType,
        scopes:
          newKeyType === 'source'
            ? ['ingest:source']
            : ['sdk:register', 'sdk:heartbeat', 'ingest:events', 'ingest:traces']
      };
      if (newKeyEnv.trim()) payload.allowedEnvironment = newKeyEnv.trim();
      if (newKeyExpiryDays && Number(newKeyExpiryDays) > 0) {
        payload.expiresInDays = Number(newKeyExpiryDays);
      }

      const res = await fetchApi(`/projects/${currentProjectId}/keys`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      if (res?.key) {
        setNewlyCreatedKey(res.key);
        setNewKeyName('');
        await loadData();
      }
    } catch (err: any) {
      setKeyError(err.message || 'Failed to create API key');
    } finally {
      setIsCreatingKey(false);
    }
  }

  async function handleRotateKey(keyId: string) {
    if (!currentProjectId) return;
    setKeyError(null);
    try {
      const res = await fetchApi(`/projects/${currentProjectId}/keys/${keyId}/rotate`, {
        method: 'POST',
        body: JSON.stringify({})
      });
      if (res?.key) {
        setNewlyCreatedKey(res.key);
      }
      await loadData();
    } catch (err: any) {
      setKeyError(err.message || 'Failed to rotate API key');
    }
  }

  async function handleRevokeKey(keyId: string) {
    if (!currentProjectId) return;
    if (!confirm('Revoke this API key immediately? SDK instances using it will be rejected.')) {
      return;
    }
    try {
      await fetchApi(`/projects/${currentProjectId}/keys/${keyId}`, { method: 'DELETE' });
      await loadData();
    } catch (err: any) {
      setKeyError(err.message || 'Failed to revoke key');
    }
  }

  async function handleAddMember() {
    if (!currentProjectId || !newMemberEmail.trim()) return;
    setIsAddingMember(true);
    setMemberError(null);
    try {
      const res = await fetchApi(`/projects/${currentProjectId}/members`, {
        method: 'POST',
        body: JSON.stringify({ email: newMemberEmail.trim(), role: newMemberRole })
      });
      if (res?.data) {
        setMembers((prev) => [...prev, res.data]);
        setNewMemberEmail('');
      }
    } catch (err: any) {
      setMemberError(err.message || 'Failed to add member.');
    } finally {
      setIsAddingMember(false);
    }
  }

  async function handleRemoveMember(memberId: string) {
    if (!currentProjectId) return;
    if (!confirm('Remove this member from the project?')) return;
    try {
      await fetchApi(`/projects/${currentProjectId}/members/${memberId}`, { method: 'DELETE' });
      setMembers((prev) => prev.filter((m) => m.id !== memberId));
    } catch (err: any) {
      setMemberError(err.message || 'Cannot remove member.');
    }
  }

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 2000);
  };

  if (!currentProjectId) {
    return (
      <div style={{ padding: '40px 0', color: 'var(--text-muted)', fontSize: 14 }}>
        Select or create a project in Projects first to configure keys and RAG settings.
      </div>
    );
  }

  const ragStatus = onboarding?.ragStatus || {};
  const indexedFiles = ragStatus.totalFiles ?? 0;
  const indexedChunks = ragStatus.totalChunks ?? 0;

  return (
    <div style={{ padding: '24px 0', maxWidth: 'var(--page-max-width)', margin: '0 auto', width: '100%' }}>
      <div className="page-header settings-head" style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 24, fontWeight: 600, color: 'var(--text-primary)', margin: 0, letterSpacing: '-0.02em' }}>
          Project Settings — {projectName || currentProjectId}
        </h1>
        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
          Configure environments, credential lifecycles, project members, and grounded RAG indexing status.
        </p>
      </div>

      {loadError && (
        <div style={{ marginBottom: 16, padding: 12, borderRadius: 8, background: 'rgba(239,68,68,0.12)', border: '1px solid #ef4444', color: 'var(--danger)', fontSize: 12 }}>
          {loadError}
        </div>
      )}

      <div className="page-grid" style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 24 }}>
        {/* 1. General Project Settings */}
        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: 24 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
            <div>
              <h3 style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>Project Configuration</h3>
              <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
                Project ID: <code style={{ color: 'var(--accent-primary)' }}>{currentProjectId}</code>
              </p>
            </div>
            {saveSuccess && (
              <span style={{ fontSize: 12, color: 'var(--success)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <Check size={14} /> Saved successfully
              </span>
            )}
          </div>

          <div className="page-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>Project Name</label>
              <input
                type="text"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                style={{ width: '100%', padding: '9px 12px', background: 'var(--surface-elevated)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text-primary)', fontSize: 13 }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>Telemetry Retention (Days)</label>
              <input
                type="number"
                value={retentionDays}
                onChange={(e) => setRetentionDays(Number(e.target.value))}
                style={{ width: '100%', padding: '9px 12px', background: 'var(--surface-elevated)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text-primary)', fontSize: 13, fontFamily: 'var(--font-mono)' }}
              />
            </div>
          </div>

          <div style={{ marginBottom: 20 }}>
            <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>Configured Environments</label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {environments.map((env) => (
                <span key={env} style={{ fontSize: 12, padding: '4px 10px', borderRadius: 9999, background: 'var(--surface-elevated)', border: '1px solid var(--border)', color: 'var(--accent-primary)', fontFamily: 'var(--font-mono)' }}>
                  {env}
                </span>
              ))}
            </div>
          </div>

          <button
            onClick={handleSaveProject}
            disabled={isSavingProject || loadingProject}
            className="btn"
            style={{ background: 'var(--action)', color: '#fff', border: 'none', padding: '8px 18px', borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
          >
            {isSavingProject ? 'Saving...' : 'Save Configuration'}
          </button>
        </div>

        {/* 2. API Key Management */}
        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: 24 }}>
          <div style={{ marginBottom: 18 }}>
            <h3 style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Key size={16} color="var(--accent-primary)" />
              API Key Lifecycle & Credential Separation
            </h3>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
              SDK ingestion keys cannot upload source code; source-indexing keys carry only <code>ingest:source</code>.
            </p>
          </div>

          {keyError && (
            <div style={{ marginBottom: 14, color: 'var(--danger)', fontSize: 12 }}>{keyError}</div>
          )}

          {newlyCreatedKey && (
            <div style={{ background: 'rgba(204, 145, 102, 0.1)', border: '1px solid var(--accent-primary)', borderRadius: 10, padding: 16, marginBottom: 20 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent-primary)', marginBottom: 4 }}>
                ONE-TIME SECRET KEY — COPY IT NOW
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 12 }}>
                Only the HMAC-SHA-256 verifier is persisted. This raw secret will never be shown again.
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                  type="text"
                  readOnly
                  value={newlyCreatedKey}
                  style={{ flex: 1, padding: '8px 12px', background: 'var(--surface-elevated)', border: '1px solid var(--border)', borderRadius: 6, color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', fontSize: 12 }}
                />
                <button
                  onClick={() => copyToClipboard(newlyCreatedKey)}
                  className="btn"
                  style={{ background: copiedKey ? '#38c976' : 'var(--accent-primary)', color: '#fff', border: 'none', padding: '8px 14px', borderRadius: 6, display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                >
                  {copiedKey ? <Check size={14} /> : <Copy size={14} />}
                  {copiedKey ? 'Copied' : 'Copy Key'}
                </button>
              </div>
            </div>
          )}

          {/* Create Key Form */}
          <div className="page-grid" style={{ display: 'grid', gridTemplateColumns: '1.6fr 0.9fr 0.9fr 0.7fr auto', gap: 8, marginBottom: 20 }}>
            <input
              type="text"
              placeholder="Key name (e.g. Payments Prod SDK)"
              value={newKeyName}
              onChange={(e) => setNewKeyName(e.target.value)}
              style={{ padding: '9px 12px', background: 'var(--surface-elevated)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text-primary)', fontSize: 13 }}
            />
            <select
              value={newKeyType}
              onChange={(e) => setNewKeyType(e.target.value as 'sdk' | 'source')}
              style={{ padding: '9px 10px', background: 'var(--surface-elevated)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text-secondary)', fontSize: 12 }}
            >
              <option value="sdk">SDK Telemetry Key</option>
              <option value="source">Source Index Key</option>
            </select>
            <select
              value={newKeyEnv}
              onChange={(e) => setNewKeyEnv(e.target.value)}
              style={{ padding: '9px 10px', background: 'var(--surface-elevated)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text-secondary)', fontSize: 12 }}
            >
              <option value="">All Environments</option>
              {environments.map((env) => (
                <option key={env} value={env}>{env}</option>
              ))}
            </select>
            <select
              value={newKeyExpiryDays}
              onChange={(e) => setNewKeyExpiryDays(e.target.value)}
              style={{ padding: '9px 10px', background: 'var(--surface-elevated)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text-secondary)', fontSize: 12 }}
            >
              <option value="">No Expiry</option>
              <option value="30">30d</option>
              <option value="90">90d</option>
              <option value="180">180d</option>
            </select>
            <button
              onClick={handleCreateKey}
              disabled={isCreatingKey || !newKeyName.trim()}
              className="btn"
              style={{ background: 'var(--surface-elevated)', border: '1px solid var(--border)', color: 'var(--text-secondary)', padding: '8px 14px', borderRadius: 8, fontSize: 12, display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}
            >
              <Plus size={14} />
              Generate
            </button>
          </div>

          {/* Keys List */}
          <div style={{ borderTop: '1px solid var(--surface-elevated)', paddingTop: 16 }}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 12, textTransform: 'uppercase' }}>
              Project Credentials ({apiKeys.length})
            </div>
            {apiKeys.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '8px 0' }}>
                No API keys issued for this project yet.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {apiKeys.map((k) => {
                  const isExpired = Boolean(k.expiresAt && new Date(k.expiresAt).getTime() < Date.now());
                  return (
                    <div
                      key={k.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '10px 14px',
                        background: 'var(--surface-elevated)',
                        border: '1px solid var(--border)',
                        borderRadius: 8
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-primary)' }}>{k.name}</span>
                          <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 4, background: k.keyType === 'source' ? 'rgba(139,92,246,0.18)' : 'rgba(204,145,102,0.18)', color: k.keyType === 'source' ? '#c4b5fd' : 'var(--accent-primary)' }}>
                            {(k.keyType || 'sdk').toUpperCase()}
                          </span>
                          {k.allowedEnvironment && (
                            <span style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                              env:{k.allowedEnvironment}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', marginTop: 2 }}>
                          {k.maskedKey || `tp_****_${k.id.slice(-4)}`} • Scopes: {(k.scopes || []).join(', ') || 'sdk'} • Last used:{' '}
                          {k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleString() : 'Never'}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        {k.revokedAt ? (
                          <span style={{ fontSize: 10, padding: '2px 8px', borderRadius: 4, background: 'rgba(248, 113, 113, 0.15)', color: 'var(--danger)' }}>
                            REVOKED
                          </span>
                        ) : isExpired ? (
                          <span style={{ fontSize: 10, padding: '2px 8px', borderRadius: 4, background: 'rgba(245, 158, 11, 0.15)', color: 'var(--warning)' }}>
                            EXPIRED
                          </span>
                        ) : (
                          <>
                            <span style={{ fontSize: 10, padding: '2px 8px', borderRadius: 4, background: 'rgba(56, 201, 118, 0.15)', color: 'var(--success)' }}>
                              ACTIVE
                            </span>
                            <button
                              title="Rotate key"
                              onClick={() => handleRotateKey(k.id)}
                              style={{ background: 'transparent', border: 'none', color: 'var(--accent-primary)', cursor: 'pointer', padding: 4 }}
                            >
                              <RotateCw size={14} />
                            </button>
                            <button
                              title="Revoke key"
                              onClick={() => handleRevokeKey(k.id)}
                              style={{ background: 'transparent', border: 'none', color: 'var(--danger)', cursor: 'pointer', padding: 4 }}
                            >
                              <Trash2 size={14} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Credential Audit History */}
            {audits.length > 0 && (
              <div style={{ marginTop: 18, borderTop: '1px solid var(--surface-elevated)', paddingTop: 14 }}>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 8, textTransform: 'uppercase' }}>
                  Credential Audit History ({audits.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {audits.slice(0, 8).map((a) => (
                    <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                      <span>
                        <strong style={{ color: 'var(--text-secondary)' }}>{a.action}</strong> • {a.keyPublicId || a.id}
                      </span>
                      <span>{new Date(a.createdAt).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 3. Team Members & Roles */}
        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: 24 }}>
          <div style={{ marginBottom: 18 }}>
            <h3 style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Users size={16} color="var(--accent-primary)" />
              Team Members & Roles
            </h3>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
              Project ownership enforced at API & repository boundary.
            </p>
          </div>

          {memberError && <div style={{ color: 'var(--danger)', fontSize: 12, marginBottom: 12 }}>{memberError}</div>}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
            <input
              type="email"
              placeholder="teammate@company.com"
              value={newMemberEmail}
              onChange={(e) => setNewMemberEmail(e.target.value)}
              style={{ flex: 1, padding: '9px 12px', background: 'var(--surface-elevated)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text-primary)', fontSize: 13 }}
            />
            <select
              value={newMemberRole}
              onChange={(e) => setNewMemberRole(e.target.value as 'owner' | 'admin' | 'member')}
              style={{ padding: '9px 12px', background: 'var(--surface-elevated)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text-secondary)', fontSize: 12 }}
            >
              <option value="member">Member</option>
              <option value="admin">Admin</option>
              <option value="owner">Owner</option>
            </select>
            <button
              onClick={handleAddMember}
              disabled={isAddingMember || !newMemberEmail.trim()}
              className="btn"
              style={{ background: 'var(--surface-elevated)', border: '1px solid var(--border)', color: 'var(--text-secondary)', padding: '8px 16px', borderRadius: 8, fontSize: 12, cursor: 'pointer' }}
            >
              Add Member
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {members.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No members listed for this project.</div>
            ) : (
              members.map((m) => (
                <div
                  key={m.id}
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'var(--surface-elevated)', border: '1px solid var(--border)', borderRadius: 8 }}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-primary)' }}>{m.email}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      Role: <strong style={{ color: 'var(--accent-primary)' }}>{m.role.toUpperCase()}</strong>
                    </div>
                  </div>
                  {m.role !== 'owner' && (
                    <button
                      onClick={() => handleRemoveMember(m.id)}
                      style={{ background: 'transparent', border: 'none', color: 'var(--danger)', cursor: 'pointer', padding: 4 }}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* 4. RAG Source Indexing Readiness */}
        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: 24 }}>
          <div style={{ marginBottom: 18 }}>
            <h3 style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Cpu size={16} color="var(--accent-primary)" />
              Authorized Source Indexing & Hybrid RAG Readiness
            </h3>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
              Source code indexing is separated from runtime SDK telemetry. Ordinary SDK initialization never uploads source files.
            </p>
          </div>

          <div className="page-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 16 }}>
            <div style={{ background: 'var(--surface-elevated)', border: '1px solid var(--border)', borderRadius: 8, padding: 12 }}>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>EMBEDDING MODEL</div>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent-primary)', marginTop: 4, fontFamily: 'var(--font-mono)' }}>
                {ragStatus.embeddingModel || 'nvidia/nemotron-3.5-embed-8b:free'}
              </div>
            </div>
            <div style={{ background: 'var(--surface-elevated)', border: '1px solid var(--border)', borderRadius: 8, padding: 12 }}>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>VERIFIED DIMENSIONS</div>
              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)', marginTop: 4, fontFamily: 'var(--font-mono)' }}>
                {ragStatus.targetDimensions ?? 1024} Dims
              </div>
            </div>
            <div style={{ background: 'var(--surface-elevated)', border: '1px solid var(--border)', borderRadius: 8, padding: 12 }}>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>INDEXED SOURCE</div>
              <div style={{ fontSize: 14, fontWeight: 600, color: indexedChunks > 0 ? 'var(--success)' : 'var(--warning)', marginTop: 4 }}>
                {indexedFiles} Files • {indexedChunks} Chunks
              </div>
            </div>
            <div style={{ background: 'var(--surface-elevated)', border: '1px solid var(--border)', borderRadius: 8, padding: 12 }}>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>DIAGNOSIS PROVIDER</div>
              <div style={{ fontSize: 12, fontWeight: 600, color: ragStatus.openRouterConfigured ? 'var(--success)' : 'var(--warning)', marginTop: 4, fontFamily: 'var(--font-mono)' }}>
                {ragStatus.diagnosisModel || 'nvidia/nemotron-3-ultra-550b-a55b:free'}
              </div>
            </div>
          </div>

          {indexedChunks === 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', marginBottom: 16, borderRadius: 8, background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.35)', color: 'var(--warning)', fontSize: 12 }}>
              <ShieldAlert size={16} />
              <span>
                Source indexing not completed for this project. AI diagnosis will report limited evidence until authorized source chunks are indexed via a <code>source</code> key.
              </span>
            </div>
          )}

          {/* SDK Onboarding Snippet */}
          <div style={{ borderTop: '1px solid var(--surface-elevated)', paddingTop: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <Code2 size={15} color="var(--accent-primary)" />
                SDK Quick Setup
              </div>
              <div style={{ display: 'flex', gap: 4 }}>
                {(['npm', 'pnpm', 'yarn'] as const).map((pkg) => (
                  <button
                    key={pkg}
                    onClick={() => setSelectedPkgManager(pkg)}
                    style={{
                      padding: '3px 8px',
                      background: selectedPkgManager === pkg ? 'var(--action)' : 'var(--surface-elevated)',
                      color: selectedPkgManager === pkg ? '#fff' : 'var(--text-muted)',
                      border: '1px solid var(--border)',
                      borderRadius: 4,
                      fontSize: 11,
                      cursor: 'pointer'
                    }}
                  >
                    {pkg}
                  </button>
                ))}
              </div>
            </div>
            <pre style={{ background: 'var(--surface-elevated)', border: '1px solid var(--border)', padding: 12, borderRadius: 8, fontSize: 12, color: 'var(--accent-primary)', fontFamily: 'var(--font-mono)', margin: '0 0 12px 0' }}>
              {selectedPkgManager === 'npm' && 'npm install @neeravgoyal/tracepilot-sdk'}
              {selectedPkgManager === 'pnpm' && 'pnpm add @neeravgoyal/tracepilot-sdk'}
              {selectedPkgManager === 'yarn' && 'yarn add @neeravgoyal/tracepilot-sdk'}
            </pre>
            <pre style={{ background: 'var(--surface-elevated)', border: '1px solid var(--border)', padding: 14, borderRadius: 8, fontSize: 12, color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)', margin: 0, lineHeight: 1.5 }}>
              {`import { init } from '@neeravgoyal/tracepilot-sdk';

init({
  apiKey: process.env.TRACEPILOT_API_KEY,
  endpoint: process.env.TRACEPILOT_ENDPOINT || '${(import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:4000/api/v1' : window.location.origin + '/api/v1')).replace(/\/api\/v1\/?$/, '')}',
  serviceName: '${(projectName || 'my-service').toLowerCase().replace(/\s+/g, '-')}',
  environment: 'production'
});`}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
