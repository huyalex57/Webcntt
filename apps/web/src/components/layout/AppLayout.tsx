import { Outlet } from 'react-router-dom';
import { Header } from './Header';
import { Sidebar } from './Sidebar';
import { Footer } from './Footer';
import { GeminiChatWidget } from '../../features/chat';

export function AppLayout() {
  return (
    <div className="min-h-screen bg-surface">
      <Header />
      <div className="mx-auto flex max-w-7xl gap-6 px-4 py-6">
        <Sidebar />
        <main className="min-w-0 flex-1">
          <Outlet />
        </main>
      </div>
      <Footer demo={import.meta.env.VITE_USE_MOCK === 'true'} />
      <GeminiChatWidget />
    </div>
  );
}
