import { AppShell } from './components/AppShell';
import { mockLogSource, mockSessions } from './data/mockSessions';
import { SessionListPage } from './features/sessions/SessionListPage';

export function App() {
  return (
    <AppShell activeNav="sessions" logSource={mockLogSource}>
      <SessionListPage sessions={mockSessions} />
    </AppShell>
  );
}
