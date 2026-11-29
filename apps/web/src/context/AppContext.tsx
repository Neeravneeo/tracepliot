import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { fetchApi, SESSION_REJECTED_EVENT } from '../api';
import { neonAuth } from '../neonAuth';

type AppContextType = {
  incidents: any[];
  projects: any[];
  currentProject: any | null;
  loading: boolean;
  error: string | null;
  lastSynced: Date | null;
  toast: string | null;
  newIncidentIds: Set<string>;
  retry: () => void;
  refreshProjects: () => Promise<void>;
  user: any | null;
  token: string | null;
  authPaused: boolean;
  sessionRejected: boolean;
  login: (email: string, pass: string) => Promise<void>;
  register: (email: string, pass: string) => Promise<void>;
  logout: () => void;
  currentProjectId: string | null;
  setCurrentProjectId: (id: string | null) => void;
  environment: string;
  setEnvironment: (env: string) => void;
  timeRange: string;
  setTimeRange: (range: string) => void;
};

const AppContext = createContext<AppContextType>({
  incidents: [],
  projects: [],
  currentProject: null,
  loading: true,
  error: null,
  lastSynced: null,
  toast: null,
  newIncidentIds: new Set(),
  retry: () => {},
  refreshProjects: async () => {},
  user: null,
  token: null,
  authPaused: false,
  sessionRejected: false,
  login: async () => {},
  register: async () => {},
  logout: () => {},
  currentProjectId: null,
  setCurrentProjectId: () => {},
  environment: 'all',
  setEnvironment: () => {},
  timeRange: '24h',
  setTimeRange: () => {}
});

export const AppProvider = ({ children }: { children: React.ReactNode }) => {
  const [authPaused, setAuthPaused] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [sessionRejected, setSessionRejected] = useState(false);
  const [user, setUser] = useState<any | null>(null);
  const [token, setToken] = useState(() => {
    const stored = localStorage.getItem('tracepilot_token');
    return stored === 'dev_testing_token' ? null : stored;
  });
  const [currentProjectId, setCurrentProjectId] = useState<string | null>(() => {
    return localStorage.getItem('tracepilot_project_id') || null;
  });
  const [projects, setProjects] = useState<any[]>([]);
  const [environment, setEnvironmentState] = useState<string>(() => {
    return localStorage.getItem('tracepilot_environment') || 'all';
  });
  const [timeRange, setTimeRange] = useState<string>('24h');

  const [incidents, setIncidents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastSynced, setLastSynced] = useState<Date | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [newIncidentIds, setNewIncidentIds] = useState<Set<string>>(new Set());
  const [retryCount, setRetryCount] = useState(0);

  const setEnvironment = useCallback((env: string) => {
    setEnvironmentState(env);
    localStorage.setItem('tracepilot_environment', env);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    if (localStorage.getItem('tracepilot_token') === 'dev_testing_token') {
      localStorage.removeItem('tracepilot_token');
    }
    async function checkAuthMode() {
      try {
        if (neonAuth) {
          const session = await neonAuth.getSession();
          const neonToken = session.data?.session?.token;
          if (neonToken && !controller.signal.aborted) {
            localStorage.setItem('tracepilot_auth_provider', 'neon');
            localStorage.setItem('tracepilot_token', neonToken);
            setToken(neonToken);
            setUser(session.data?.user ?? null);
          }
        }
        const response = await fetchApi('/auth/status', { signal: controller.signal });
        if (!controller.signal.aborted) setAuthPaused(response?.authPaused === true);
      } catch {
        // Without confirmation from the API, require a user session.
      } finally {
        if (!controller.signal.aborted) setAuthReady(true);
      }
    }
    void checkAuthMode();
    return () => controller.abort();
  }, []);

  const retry = useCallback(() => {
    setLoading(true);
    setError(null);
    setRetryCount(c => c + 1);
  }, []);

  const login = async (email: string, pass: string) => {
    const res = await fetchApi('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password: pass })
    });
    setSessionRejected(false);
    localStorage.removeItem('tracepilot_auth_provider');
    localStorage.setItem('tracepilot_token', res.token);
    setToken(res.token);
    setUser(res.user);
    setRetryCount(c => c + 1);
  };

  const register = async (email: string, pass: string) => {
    const res = await fetchApi('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password: pass })
    });
    setSessionRejected(false);
    localStorage.removeItem('tracepilot_auth_provider');
    localStorage.setItem('tracepilot_token', res.token);
    setToken(res.token);
    setUser(res.user);
    setRetryCount(c => c + 1);
  };

  const logout = useCallback(() => {
    if (localStorage.getItem('tracepilot_auth_provider') === 'neon') void neonAuth?.signOut();
    localStorage.removeItem('tracepilot_auth_provider');
    localStorage.removeItem('tracepilot_token');
    localStorage.removeItem('tracepilot_project_id');
    setToken(null);
    setUser(null);
    setProjects([]);
    setCurrentProjectId(null);
    setIncidents([]);
    setError(null);
    setSessionRejected(false);
  }, []);

  useEffect(() => {
    function handleRejectedSession() {
      logout();
      setAuthPaused(false);
      setSessionRejected(true);
    }
    window.addEventListener(SESSION_REJECTED_EVENT, handleRejectedSession);
    return () => window.removeEventListener(SESSION_REJECTED_EVENT, handleRejectedSession);
  }, [logout]);

  const refreshProjects = useCallback(async () => {
    if (!token && !authPaused) return;
    try {
      const resp = await fetchApi('/projects');
      const list = Array.isArray(resp?.data) ? resp.data : [];
      setProjects(list);
      setCurrentProjectId((prev) => {
        if (prev && list.some((project: any) => project.id === prev)) return prev;
        return list[0]?.id ?? null;
      });
    } catch (err) {
      console.error('Failed to load projects', err);
    }
  }, [token, authPaused]);

  useEffect(() => {
    if (currentProjectId) {
      localStorage.setItem('tracepilot_project_id', currentProjectId);
    } else {
      localStorage.removeItem('tracepilot_project_id');
    }
  }, [currentProjectId]);

  useEffect(() => {
    if (!authReady) return;
    let isMounted = true;
    let initialLoadDone = false;
    let knownIds = new Set<string>();
    setIncidents([]);

    const loadData = async () => {
      if (!token && !authPaused) {
        setLoading(false);
        return;
      }

      try {
        await refreshProjects();
        if (!isMounted) return;

        const params = new URLSearchParams({ limit: '100' });
        if (currentProjectId) params.set('projectId', currentProjectId);
        if (environment && environment !== 'all') params.set('environment', environment);
        const resp = await fetchApi(`/incidents?${params.toString()}`);
        if (!isMounted) return;
        
        const incs = resp.data || [];
        setIncidents(incs);
        setLastSynced(new Date());
        setError(null); // Clear error on successful fetch

        if (initialLoadDone) {
          const currentIds = new Set<string>(incs.map((i: any) => String(i.id)));
          const newIds = new Set<string>();
          let hasNew = false;
          
          for (const id of Array.from(currentIds)) {
            if (!knownIds.has(id)) {
              newIds.add(id);
              hasNew = true;
            }
          }

          if (hasNew) {
            setNewIncidentIds(newIds);
            const latestNew = incs.find((i:any) => newIds.has(String(i.id)));
            if (latestNew) {
              setToast(`New incident detected: ${latestNew.exceptionType}`);
              setTimeout(() => setToast(null), 4000);
              setTimeout(() => setNewIncidentIds(new Set()), 5000); // Clear highlight
            }
          }
          knownIds = currentIds;
        } else {
          knownIds = new Set<string>(incs.map((i: any) => String(i.id)));
          initialLoadDone = true;
        }
      } catch (err: any) {
        if (!isMounted) return;
        console.error("Failed to load incidents", err);
        setError(err.message || 'Unable to connect to TracePilot API');
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    loadData();
    const interval = setInterval(loadData, 5000);
    return () => { isMounted = false; clearInterval(interval); };
  }, [authReady, authPaused, retryCount, token, currentProjectId, environment, refreshProjects]);

  const currentProject = projects.find((p: any) => p.id === currentProjectId) || null;

  return (
    <AppContext.Provider value={{ 
      incidents, projects, currentProject, loading, error, lastSynced, toast, newIncidentIds, retry, refreshProjects,
      user, token, authPaused, sessionRejected, login, register, logout, currentProjectId, setCurrentProjectId,
      environment, setEnvironment, timeRange, setTimeRange
    }}>
      {children}
    </AppContext.Provider>
  );
};

export const useAppContext = () => useContext(AppContext);
