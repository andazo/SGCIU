import { Component, lazy, Suspense } from 'react';

const CitizenPortal = lazy(() => import('./CitizenPortal'));
const AdminApp = lazy(() => import('./AdminApp'));

class PortalLoadBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) return <main className="portalLoading" role="alert"><h1>No se pudo abrir el portal</h1><p>Revise su conexión y vuelva a cargar la página.</p><button type="button" onClick={() => window.location.reload()}>Volver a cargar</button></main>;
    return this.props.children;
  }
}

export default function App() {
  const Portal = window.location.pathname.startsWith('/admin') ? AdminApp : CitizenPortal;
  return <PortalLoadBoundary><Suspense fallback={<main className="portalLoading" role="status">Abriendo SGCIU…</main>}><Portal /></Suspense></PortalLoadBoundary>;
}
