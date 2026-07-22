import { HostApp } from './host/HostApp';
import { PlayerApp } from './player/PlayerApp';
import { GameProvider } from './state/GameContext';

/** Routes to the host (cast/shared-screen) view or player (own-device) view by URL path. */
export function App() {
  const isHost = window.location.pathname.startsWith('/host');
  return <GameProvider>{isHost ? <HostApp /> : <PlayerApp />}</GameProvider>;
}
