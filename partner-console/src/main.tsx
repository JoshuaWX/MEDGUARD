import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

type ConsoleBoundaryState = { failed: boolean };

class ConsoleBoundary extends Component<{ children: ReactNode }, ConsoleBoundaryState> {
  state: ConsoleBoundaryState = { failed: false };

  static getDerivedStateFromError(): ConsoleBoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('partner_console_render_failed', {
      category: error.name || 'render_error',
      componentStackPresent: Boolean(info.componentStack),
    });
  }

  render() {
    if (this.state.failed) {
      return (
        <main className="center-page">
          <section className="state-card" role="alert">
            <h1>The console could not open</h1>
            <p>No record was changed. Reload the page; if the problem continues, ask the MedGuard administrator to check this deployment.</p>
            <button className="primary" onClick={() => window.location.reload()}>Reload console</button>
          </section>
        </main>
      );
    }

    return this.props.children;
  }
}

const root = document.getElementById('root');
if (!root) throw new Error('Partner console root element is missing.');

createRoot(root).render(
  <StrictMode>
    <ConsoleBoundary><App /></ConsoleBoundary>
  </StrictMode>,
);
