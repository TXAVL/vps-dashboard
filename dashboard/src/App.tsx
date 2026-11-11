// ZenPanel - Router chính + cổng đăng nhập
import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { getToken, onAuthChange } from './lib/api';
import { PanelProvider } from './lib/panel';
import { FeedbackProvider } from './components/feedback';
import { JobsProvider } from './components/jobs';
import { TooltipLayer } from './components/TooltipLayer';
import { WhatsNewProvider } from './components/WhatsNew';
import { Shell } from './components/layout/Shell';
import { InAppBrowserGuard } from './components/InAppBrowserGuard';
import { Spinner } from './components/ui';
import { Login } from './views/Login';

const Overview = lazy(() => import('./views/Overview'));
const Processes = lazy(() => import('./views/Processes'));
const Services = lazy(() => import('./views/Services'));
const Firewall = lazy(() => import('./views/Firewall'));
const Docker = lazy(() => import('./views/Docker'));
const AppStore = lazy(() => import('./views/AppStore'));
const TerminalView = lazy(() => import('./views/Terminal'));
const Websites = lazy(() => import('./views/Websites'));
const FileManager = lazy(() => import('./views/FileManager'));
const Databases = lazy(() => import('./views/Databases'));
const Security = lazy(() => import('./views/Security'));
const Settings = lazy(() => import('./views/Settings'));
const Tasks = lazy(() => import('./views/Tasks'));
const Speedtest = lazy(() => import('./views/Speedtest'));
const ProcManager = lazy(() => import('./views/ProcManager'));
const AiGateway = lazy(() => import('./views/AiGateway'));
const ApiTester = lazy(() => import('./views/ApiTester'));
const Cleanup = lazy(() => import('./views/Cleanup'));
const Backups = lazy(() => import('./views/Backups'));
const Logs = lazy(() => import('./views/Logs'));
const Access = lazy(() => import('./views/Access'));
const Alerts = lazy(() => import('./views/Alerts'));
const Malware = lazy(() => import('./views/Malware'));
const ApiAccess = lazy(() => import('./views/ApiAccess'));
const Uptime = lazy(() => import('./views/Uptime'));

export function App() {
  const [authed, setAuthed] = useState(Boolean(getToken()));
  useEffect(() => onAuthChange(setAuthed), []);

  return (
    <FeedbackProvider>
      <InAppBrowserGuard />
      <TooltipLayer />
      {!authed ? (
        <Login />
      ) : (
        <PanelProvider>
          <JobsProvider>
          <WhatsNewProvider>
          <Shell>
            <Suspense fallback={<Spinner />}>
              <Routes>
                <Route path="/" element={<Overview />} />
                <Route path="/cleanup" element={<Cleanup />} />
                <Route path="/backups" element={<Backups />} />
                <Route path="/logs" element={<Logs />} />
                <Route path="/access" element={<Access />} />
                <Route path="/alerts" element={<Alerts />} />
                <Route path="/uptime" element={<Uptime />} />
                <Route path="/malware" element={<Malware />} />
                <Route path="/integrations" element={<ApiAccess />} />
                <Route path="/processes" element={<Processes />} />
                <Route path="/services" element={<Services />} />
                <Route path="/firewall" element={<Firewall />} />
                <Route path="/docker" element={<Docker />} />
                <Route path="/apps" element={<AppStore />} />
                <Route path="/terminal" element={<TerminalView />} />
                <Route path="/websites" element={<Websites />} />
                <Route path="/files" element={<FileManager />} />
                <Route path="/databases" element={<Databases />} />
                <Route path="/security" element={<Security />} />
                <Route path="/settings" element={<Settings />} />
                <Route path="/tasks" element={<Tasks />} />
                <Route path="/speedtest" element={<Speedtest />} />
                <Route path="/procs" element={<ProcManager />} />
                <Route path="/ai" element={<AiGateway />} />
                <Route path="/api-tester" element={<ApiTester />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </Shell>
          </WhatsNewProvider>
          </JobsProvider>
        </PanelProvider>
      )}
    </FeedbackProvider>
  );
}
