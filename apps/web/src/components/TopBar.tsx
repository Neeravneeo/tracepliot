import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, Layers, Moon, Server, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useAppContext } from '../context/AppContext';
import NavbarFilter from './NavbarFilter';

export default function TopBar() {
  const location = useLocation();
  const { theme, toggleTheme } = useTheme();
  const {
    projects,
    currentProjectId,
    setCurrentProjectId,
    currentProject,
    environment,
    setEnvironment
  } = useAppContext();

  // Derive current page title for breadcrumb
  const getPageTitle = () => {
    const path = location.pathname;
    if (path === '/' || path === '/dashboard') return 'Dashboard';
    if (path.startsWith('/incidents')) return 'Incidents';
    if (path.startsWith('/traces')) return 'Traces';
    if (path.includes('scanner')) return 'Website Scanner';
    if (path.startsWith('/projects')) return 'Projects';
    if (path.startsWith('/settings')) return 'Settings';
    return 'Dashboard';
  };

  const isDark = theme === 'dark';
  const connectionState: string = currentProject?.connectionState || currentProject?.connectionSummary?.connectionState || 'awaiting';
  const stateLabel =
    connectionState === 'connected'
      ? 'SDK CONNECTED'
      : connectionState === 'delayed'
        ? 'SDK DELAYED'
        : connectionState === 'offline'
          ? 'SDK OFFLINE'
          : 'AWAITING SDK';
  const stateColor =
    connectionState === 'connected'
      ? '#10B981'
      : connectionState === 'delayed'
        ? '#F59E0B'
        : connectionState === 'offline'
          ? '#EF4444'
          : '#9194a1';

  const envOptions = Array.from(
    new Set([
      ...(Array.isArray(currentProject?.environments) ? currentProject.environments : []),
      'production',
      'staging',
      'development',
      'test'
    ])
  );

  return (
    <header className="tp-topbar">
      <div className="tp-topbar-left">
        <nav className="tp-breadcrumb tp-breadcrumb-badges" aria-label="Breadcrumb">
          <ol>
            <li>
              <Link to="/dashboard" className="tp-breadcrumb-brand">TracePilot</Link>
            </li>
            <li aria-hidden="true"><ArrowRight size={14} /></li>
            <li><span className="tp-breadcrumb-current" aria-current="page">{getPageTitle()}</span></li>
          </ol>
        </nav>

        <NavbarFilter
          label="Project"
          value={currentProjectId ?? ''}
          options={projects.map(({ id, name }) => ({ value: id, label: name }))}
          icon={Layers}
          onChange={setCurrentProjectId}
          emptyLabel="NO PROJECTS"
        />
        <NavbarFilter
          label="Environment"
          value={environment}
          options={[
            { value: 'all', label: 'ALL ENVIRONMENTS' },
            ...envOptions.filter((env) => env !== 'all').map((env) => ({ value: env, label: env.toUpperCase() })),
          ]}
          icon={Server}
          onChange={setEnvironment}
          emptyLabel={environment.toUpperCase()}
        />
      </div>

      <div className="tp-topbar-right">
        <div
          className="tp-live-pill"
          role="status"
          style={{
            borderColor: `${stateColor}44`,
            color: stateColor
          }}
          title={
            currentProject
              ? `${currentProject.connectedInstances ?? 0}/${currentProject.instanceCount ?? 0} instances connected`
              : 'No connected instances yet'
          }
        >
          <span
            className="tp-live-dot"
            style={{
              backgroundColor: stateColor,
              boxShadow: connectionState === 'connected' ? `0 0 8px ${stateColor}` : 'none',
              animation: connectionState === 'connected' ? undefined : 'none'
            }}
          ></span>
          <span>{stateLabel}</span>
        </div>

        <button
          className="tp-theme-btn"
          onClick={toggleTheme}
          aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
        >
          {isDark ? <Moon size={14} /> : <Sun size={14} />}
        </button>
      </div>
    </header>
  );
}