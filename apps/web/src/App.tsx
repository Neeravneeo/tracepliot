import { BrowserRouter as Router, Routes, Route, Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import LandingPage from './pages/LandingPage';
import Overview from './pages/Overview';
import Incidents from './pages/Incidents';
import IncidentDetail from './pages/IncidentDetail';
import Traces from './pages/Traces';
import WebsiteScannerPage from './pages/WebsiteScanner/WebsiteScannerPage';
import ScanProgressPage from './pages/WebsiteScanner/ScanProgressPage';
import WebsiteHealthReport from './pages/WebsiteScanner/WebsiteHealthReport';
import DetailedBugView from './pages/WebsiteScanner/DetailedBugView';
import Projects from './pages/Projects';
import Settings from './pages/Settings';
import TopBar from './components/TopBar';
import Toast from './components/Toast';
import { useAppContext, AppProvider } from './context/AppContext';
import { neonAuth } from './neonAuth';
import { ThemeProvider } from './context/ThemeContext';
import {
  ArrowLeft, Eye, EyeOff,
  LayoutGrid,
  AlertTriangle,
  Activity,
  Globe,
  Layers,
  Settings as SettingsIcon,
  ChevronDown,
  Menu,
  X,
  LogOut
} from 'lucide-react';
import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Chrome, Github } from 'lucide-react-brands';
import './index.css';
import './workspace.css';
import ScrollMotion from './components/ScrollMotion';
import authArtwork from './assets/landing/signal-poster.webp';

export default function App() {
  return (
    <Router><ThemeProvider>
      <AppProvider>
        <AppContent />
      </AppProvider>
    </ThemeProvider></Router>
  );
}

function Sidebar() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAppContext();
  const [showUserMenu, setShowUserMenu] = useState(false);

  const [menuOpen, setMenuOpen] = useState(false);
  const isDashboardActive = location.pathname === '/dashboard';
  const displayEmail = user?.email || 'developer@tracepilot.dev';
  const userInitial = displayEmail.charAt(0).toUpperCase() || 'D';

  return (
    <aside className="tp-sidebar" data-open={menuOpen} onKeyDown={e => { if (e.key === 'Escape') setMenuOpen(false); }}>
      {/* 1. TRACEPILOT LOGO */}
      <div className="tp-sidebar-header">
        <button
          className="tp-logo-btn"
          onClick={() => { setMenuOpen(false); navigate('/dashboard'); }}
          title="TracePilot Dashboard"
        >
          <span className="tp-logo-mark">//</span>
          <span className="tp-logo-text">TracePilot</span>
        </button>
        <button type="button" className="workspace-nav-toggle" aria-label={menuOpen ? "Close navigation" : "Open navigation"} aria-expanded={menuOpen} aria-controls="workspace-nav" onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X size={20} /> : <Menu size={20} />}</button>
      </div>

      {/* 2. NAVIGATION */}
      <nav id="workspace-nav" aria-label="Workspace" onClick={() => setMenuOpen(false)} style={{ display: 'flex', flexDirection: 'column' }}>
        <div className="tp-nav-section-title">MONITOR</div>

        <NavLink
          end to="/dashboard"
          className={`tp-nav-link ${isDashboardActive ? 'active' : ''}`}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <LayoutGrid size={15} style={{ color: isDashboardActive ? 'var(--accent-gold)' : 'var(--text-muted)' }} />
            <span>Overview</span>
          </div>
        </NavLink>

        <NavLink
          to="/incidents"
          className={({ isActive }) => `tp-nav-link ${isActive ? 'active' : ''}`}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <AlertTriangle size={15} />
            <span>Incidents</span>
          </div>
        </NavLink>

        <NavLink
          to="/traces"
          className={({ isActive }) => `tp-nav-link ${isActive ? 'active' : ''}`}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Activity size={15} />
            <span>Traces</span>
          </div>
        </NavLink>

        <NavLink
          to="/dashboard/website-scanner"
          className={({ isActive }) => `tp-nav-link ${isActive ? 'active' : ''}`}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Globe size={15} />
            <span>Website Scanner</span>
          </div>

        </NavLink>

        <div className="tp-nav-section-title">CONFIGURE</div>

        <NavLink
          to="/projects"
          className={({ isActive }) => `tp-nav-link ${isActive ? 'active' : ''}`}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Layers size={15} />
            <span>Projects</span>
          </div>
        </NavLink>

        <NavLink
          to="/settings"
          className={({ isActive }) => `tp-nav-link ${isActive ? 'active' : ''}`}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <SettingsIcon size={15} />
            <span>Settings</span>
          </div>
        </NavLink>
      </nav>

      {/* 3. FOOTER USER PROFILE */}
      <div className="tp-sidebar-footer">
        <div style={{ position: 'relative', width: '100%' }}>
          <button
            className="tp-user-pill"
            style={{ width: '100%', justifyContent: 'space-between' }}
            onClick={() => setShowUserMenu(!showUserMenu)}
            aria-label="User Account Menu"
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, overflow: 'hidden' }}>
              <div className="tp-user-avatar">{userInitial}</div>
              <span style={{ fontSize: 11, color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {displayEmail}
              </span>
            </div>
            <ChevronDown size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          </button>

          {showUserMenu && (
            <div
              style={{
                position: 'absolute',
                bottom: '100%',
                left: 0,
                right: 0,
                marginBottom: 8,
                background: '#121317',
                border: '1px solid var(--border)',
                borderRadius: 8,
                padding: '6px 8px',
                boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
                zIndex: 50
              }}
            >
              <button
                onClick={() => {
                  setShowUserMenu(false);
                  logout();
                  navigate('/');
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  width: '100%',
                  padding: '6px 8px',
                  background: 'none',
                  border: 'none',
                  color: 'var(--danger)',
                  fontSize: 12,
                  cursor: 'pointer',
                  borderRadius: 4
                }}
              >
                <LogOut size={13} />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

function AuthenticatedAppLayout() {
  const { token, authPaused, loading } = useAppContext();
  const wrapper = useRef<HTMLElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();

  if (loading) {
    return <div className="layout" style={{ justifyContent: 'center', alignItems: 'center', color: 'var(--text-muted)' }}>Loading TracePilot...</div>;
  }

  if (!token && !authPaused) {
    return <TracePilotAuth requireLogin />;
  }

  return (
    <div className="layout workspace">
      <Sidebar />
      <main className="main-content" ref={wrapper}>
        <ScrollMotion key={pathname} wrapper={wrapper} content={content} />
        <TopBar />
        <div className="content-wrapper" ref={content}>
          <Routes>
            <Route path="dashboard" element={<Overview />} />
            <Route path="incidents" element={<Incidents />} />
            <Route path="incidents/:id" element={<IncidentDetail />} />
            <Route path="traces" element={<Traces />} />
            <Route path="dashboard/website-scanner" element={<WebsiteScannerPage />} />
            <Route path="dashboard/website-scanner/scans/:scanId" element={<ScanProgressPage />} />
            <Route path="dashboard/website-scanner/reports/:scanId" element={<WebsiteHealthReport />} />
            <Route path="dashboard/website-scanner/bugs/:bugId" element={<DetailedBugView />} />
            <Route path="scanner" element={<WebsiteScannerPage />} />
            <Route path="projects" element={<Projects />} />
            <Route path="settings" element={<Settings />} />
            <Route path="*" element={<Overview />} />
          </Routes>
        </div>
      </main>
      <Toast />
    </div>
  );
}

function AppContent() {
  return (
      <Routes>
        {/* Public Landing Page Routes */}
        <Route path="/" element={<LandingPage />} />
        <Route path="/home" element={<LandingPage />} />
        <Route path="/landing" element={<LandingPage />} />
        <Route path="/auth" element={<TracePilotAuth />} />

        {/* Authenticated Dashboard & Monitoring Routes */}
        <Route path="/*" element={<AuthenticatedAppLayout />} />
      </Routes>
  );
}

function TracePilotAuth({ requireLogin = false }: { requireLogin?: boolean }) {
  const { login, register, sessionRejected } = useAppContext();
  const navigate = useNavigate();
  const { search } = useLocation();
  const [isLogin, setIsLogin] = useState(() => requireLogin || new URLSearchParams(search).get('mode') === 'signin');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const reduceMotion = useReducedMotion();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setError('');
    setBusy(true);
    try {
      const authenticate = isLogin ? login : register;
      await authenticate(String(values.get('email')).trim(), String(values.get('password')));
      if (!requireLogin) navigate('/dashboard', { replace: true });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message.replace(/^API Error: /, '') : 'Authentication failed. Try again.');
    } finally {
      setBusy(false);
    }
  }

  const reveal = {
    hidden: { opacity: 0, y: reduceMotion ? 0 : 10 },
    visible: { opacity: 1, y: 0, transition: { duration: reduceMotion ? 0 : 0.5 } },
  };

  return (
    <main className="aurora flex min-h-screen w-full bg-black p-2 selection:bg-white/30 motion-safe:transition-all motion-safe:duration-500 lg:h-screen lg:overflow-hidden lg:p-4">
      <section aria-label="About TracePilot" className="relative hidden h-full w-[52%] shrink-0 flex-col items-center justify-end overflow-hidden rounded-3xl bg-brand-gray px-12 pb-32 shadow-2xl lg:flex">
        <img src={authArtwork} alt="" className="absolute inset-0 h-full w-full object-cover" />
        <motion.div className="z-10 w-full max-w-xs space-y-8 text-center" initial={reduceMotion ? false : 'hidden'} animate="visible" variants={{ hidden: { opacity: 0 }, visible: { opacity: 1, transition: { staggerChildren: 0.15, delayChildren: 0.2 } } }}>
          <motion.div variants={reveal} className="aurora-brand justify-center"><span className="tp-logo-mark" aria-hidden="true">//</span> TracePilot</motion.div>
          <motion.div variants={reveal} className="aurora-hero-heading space-y-2">
              <h2 className="text-4xl font-medium tracking-tight">Investigate production errors</h2>
              <p className="px-2 text-sm leading-relaxed text-white/90">Connect stack traces to relevant source code and review likely causes with evidence.</p>
          </motion.div>
          <motion.ol variants={reveal} className="list-none space-y-2 text-left">
              <StepItem number={1} text="Create a project" active />
              <StepItem number={2} text="Connect your service with the SDK" />
              <StepItem number={3} text="Review incident evidence" />
          </motion.ol>
        </motion.div>
      </section>

      <section aria-labelledby="aurora-title" className="aurora-form-panel relative flex min-w-0 flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-12 sm:px-12 lg:overflow-hidden lg:px-16 lg:py-6 xl:px-24">
        <Link to="/" className="aurora-home inline-flex items-center gap-2 text-xs text-white/60 hover:text-white"><ArrowLeft size={14} /> TracePilot</Link>
        <motion.div className="w-full max-w-xl space-y-8 sm:space-y-10 lg:space-y-6" initial={reduceMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: reduceMotion ? 0 : 0.8, ease: 'easeOut' }}>
          <header className="space-y-2">
            <div className="aurora-brand aurora-mobile-brand mb-5 lg:hidden"><span className="tp-logo-mark" aria-hidden="true">//</span> TracePilot</div>
            <h1 id="aurora-title" className="text-3xl font-medium tracking-tight">{isLogin ? 'Welcome back' : 'Create your TracePilot account'}</h1>
            <p className="text-sm text-[#9a9a9a]">{isLogin ? 'Log in to review incidents in your TracePilot workspace.' : 'Create an account to set up your first project and connect a service.'}</p>
            {requireLogin && sessionRejected && <p role="status" className="text-sm text-white/60">Your session is no longer valid. Sign in again to continue.</p>}
          </header>

          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-4">
              <button type="button" disabled={!neonAuth || busy} onClick={async () => {
                if (!neonAuth) return;
                setError('');
                setBusy(true);
                try {
                  const result = await neonAuth.signIn.social({ provider: 'google', callbackURL: `${window.location.origin}/dashboard` });
                  if (result.error) setError(result.error.message || 'Google sign-in failed.');
                } catch (failure) {
                  setError(failure instanceof Error ? failure.message : 'Google sign-in failed.');
                } finally { setBusy(false); }
              }} className="flex h-11 items-center justify-center gap-2 rounded-xl border border-white/10 bg-black text-sm font-medium hover:bg-white/5 disabled:opacity-50"><Chrome size={17} /> Google</button>
              <SocialButton icon={<Github size={17} />} label="GitHub" />
            </div>
            <p id="aurora-social-status" className="text-center text-xs text-white/60">GitHub sign-in is currently unavailable.</p>
          </div>

          <div className="aurora-divider flex items-center" aria-hidden="true"><span className="bg-black px-4 text-xs font-medium tracking-widest text-white/40 uppercase">Or</span></div>

          <form className="space-y-3.5" onSubmit={submit} key={String(isLogin)}>
            {!isLogin && <div className="grid grid-cols-2 gap-4">
              <InputGroup label="First Name" placeholder="Alex" type="text" name="given-name" />
              <InputGroup label="Last Name" placeholder="Morgan" type="text" name="family-name" />
            </div>}
            <InputGroup label="Email" placeholder="you@example.com" type="email" name="email" />
            <InputGroup label="Password" placeholder={isLogin ? 'Enter your password' : 'Create a password'} type="password" name={isLogin ? 'current-password' : 'new-password'} />
            {error && <p role="alert" className="text-sm text-[#ffb4bd]">{error}</p>}
            <button type="submit" disabled={busy} className="mt-4 h-14 w-full rounded-xl bg-white font-semibold text-black hover:bg-white/90 active:scale-[0.98] disabled:opacity-60">
              {busy ? (isLogin ? 'Logging in…' : 'Creating account…') : (isLogin ? 'Log in' : 'Create Account')}
            </button>
          </form>

          <p className="text-center text-sm text-white/60">
            {isLogin ? 'New to TracePilot?' : 'Already have a TracePilot account?'}{' '}
            <button type="button" disabled={busy} className="font-medium text-white underline underline-offset-4 hover:text-[#cab2ff]" onClick={() => { setError(''); setIsLogin(!isLogin); }}>{isLogin ? 'Create an account' : 'Log in'}</button>
          </p>
        </motion.div>
      </section>
    </main>
  );
}

function StepItem({ number, text, active = false }: { number: number; text: string; active?: boolean }) {
  return (
    <li
      
      className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${active ? 'border border-white bg-white text-black' : 'border-none bg-brand-gray text-white'}`}
    >
      <span className={`grid size-6 shrink-0 place-items-center rounded-full text-xs ${active ? 'bg-black text-white' : 'bg-white/10 text-white/40'}`}>{number}</span>
      {text}
    </li>
  );
}

function SocialButton({ icon, label }: { icon: ReactNode; label: string }) {
  return (
    <button type="button" disabled aria-describedby="aurora-social-status" className="flex h-11 items-center justify-center gap-2 rounded-xl border border-white/10 bg-black text-sm font-medium hover:bg-white/5">
      <span aria-hidden="true">{icon}</span>{label}
    </button>
  );
}

function InputGroup({ label, placeholder, type, name }: { label: string; placeholder: string; type: string; name: string }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const password = type === 'password';
  const newPassword = name === 'new-password';
  const hint = `${id}-hint`;

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-white">{label}</label>
      <div className="relative">
        <input id={id} type={visible ? 'text' : type} name={password ? 'password' : name} autoComplete={name} placeholder={placeholder} minLength={newPassword ? 8 : undefined} aria-describedby={newPassword ? hint : undefined} required className={`h-11 w-full rounded-xl border-none bg-brand-gray px-4 text-white placeholder:text-white/20 focus:ring-2 focus:ring-white/20 ${password ? 'pr-12' : ''}`} />
        {password && <button type="button" aria-label={visible ? 'Hide password' : 'Show password'} className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-xl text-white/60 hover:text-white" onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={17} /> : <Eye size={17} />}</button>}
      </div>
      {newPassword && <small id={hint} className="text-xs text-white/60">Requires at least 8 symbols.</small>}
    </div>
  );
}
