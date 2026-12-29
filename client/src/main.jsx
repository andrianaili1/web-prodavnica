import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AppState } from './state';
import './styles.css';

const root = createRoot(document.getElementById('root'));
root.render(<p className="page-note">Се стартува продавницата…</p>);

async function waitForServer() {
  for (let attempt = 0; attempt < 90; attempt += 1) {
    try {
      const response = await fetch('/api/health');
      if (response.ok) return;
    } catch {
      // Серверот сè уште се стартува.
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

waitForServer().then(() => {
  root.render(
    <BrowserRouter>
      <AppState>
        <App />
      </AppState>
    </BrowserRouter>,
  );
});
