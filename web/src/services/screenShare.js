const configuredWebSocketUrl = import.meta.env.VITE_WS_URL?.trim();

export function createScreenShareSocket() {
  const token = localStorage.getItem('access_token');
  if (!token) throw new Error('Sign in again before starting screen sharing.');

  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const socket = new WebSocket(
    configuredWebSocketUrl?.replace(/\/+$/, '') ||
      `${protocol}//${window.location.host}/ws`,
    ['disanalyzer', `auth.${token}`]
  );

  return socket;
}

export function waitForIceGatheringComplete(peer, timeoutMs = 15000) {
  if (peer.iceGatheringState === 'complete') return Promise.resolve();

  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      peer.removeEventListener('icegatheringstatechange', onStateChange);
      reject(new Error('TURN relay setup timed out. Check the screen-sharing server configuration.'));
    }, timeoutMs);

    const onStateChange = () => {
      if (peer.iceGatheringState !== 'complete') return;
      window.clearTimeout(timeout);
      peer.removeEventListener('icegatheringstatechange', onStateChange);
      resolve();
    };

    peer.addEventListener('icegatheringstatechange', onStateChange);
  });
}

export function hasRelayCandidate(peer) {
  return / typ relay(?: |$)/m.test(peer.localDescription?.sdp || '');
}
