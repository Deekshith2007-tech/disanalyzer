import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { toast } from 'react-hot-toast';
import { useAuth } from './AuthContext';
import api from '../services/api';
import {
  createScreenShareSocket,
  hasRelayCandidate,
  waitForIceGatheringComplete,
} from '../services/screenShare';

const ScreenShareContext = createContext(null);

export function ScreenShareProvider({ children }) {
  const { user } = useAuth();
  const socketRef = useRef(null);
  const peerRef = useRef(null);
  const localStreamRef = useRef(null);
  const currentBlockIdRef = useRef(null);
  const pendingOfferRef = useRef(null);
  const iceConfigRef = useRef(null);
  const prepareGenerationRef = useRef(0);
  const shareGenerationRef = useRef(0);
  const exitReportedRef = useRef(false);
  const [socketReady, setSocketReady] = useState(false);
  const [preparedBlockId, setPreparedBlockId] = useState(null);
  const [preparingBlockId, setPreparingBlockId] = useState(null);
  const [prepareError, setPrepareError] = useState('');
  const [shareStatus, setShareStatus] = useState('idle');
  const [shareRequest, setShareRequest] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [viewingBlockId, setViewingBlockId] = useState(null);

  const stopSharing = useCallback((notify = true) => {
    shareGenerationRef.current += 1;
    const blockId = currentBlockIdRef.current;
    const socket = socketRef.current;
    if (
      notify &&
      blockId &&
      socket?.readyState === WebSocket.OPEN
    ) {
      socket.send(JSON.stringify({ type: 'share:end', blockId }));
    }

    peerRef.current?.close();
    peerRef.current = null;
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;
    currentBlockIdRef.current = null;
    pendingOfferRef.current = null;
    setShareStatus('idle');
    setShareRequest(null);
    setRemoteStream(null);
    setViewingBlockId(null);
  }, []);

  const prepareScreenShare = useCallback(async (blockId) => {
    if (iceConfigRef.current?.blockId === blockId) {
      setPreparedBlockId(blockId);
      return;
    }

    const generation = ++prepareGenerationRef.current;
    setPreparingBlockId(blockId);
    setPreparedBlockId(null);
    setPrepareError('');
    try {
      const { data } = await api.get(`/study-blocks/${blockId}/screen-share/ice-servers`);
      if (generation !== prepareGenerationRef.current) return;
      iceConfigRef.current = {
        blockId,
        iceServers: data.iceServers,
        iceTransportPolicy: data.iceTransportPolicy,
      };
      setPreparedBlockId(blockId);
    } catch (error) {
      if (generation !== prepareGenerationRef.current) return;
      setPrepareError(error.response?.data?.message || error.message || 'Unable to prepare screen sharing.');
    } finally {
      if (generation === prepareGenerationRef.current) setPreparingBlockId(null);
    }
  }, []);

  useEffect(() => {
    if (!user) return undefined;

    let socket;
    try {
      socket = createScreenShareSocket();
    } catch (error) {
      toast.error(error.message);
      return undefined;
    }

    socketRef.current = socket;
    socket.addEventListener('open', () => setSocketReady(true));
    socket.addEventListener('close', () => {
      setSocketReady(false);
      stopSharing(false);
    });
    socket.addEventListener('error', () => setSocketReady(false));
    socket.addEventListener('message', async (event) => {
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        toast.error('Received an invalid screen-sharing message.');
        return;
      }

      if (message.type === 'share:offer' && user.role === 'GUARDIAN') {
        if (currentBlockIdRef.current && currentBlockIdRef.current !== message.blockId) {
          socket.send(JSON.stringify({ type: 'share:end', blockId: message.blockId }));
          toast.error('Another screen-sharing session is already active. End it before accepting another.');
          return;
        }
        pendingOfferRef.current = message;
        currentBlockIdRef.current = message.blockId;
        setShareRequest(message);
        return;
      }

      if (message.type === 'share:answer' && user.role === 'STUDENT') {
        if (message.blockId !== currentBlockIdRef.current || !peerRef.current) return;
        const generation = shareGenerationRef.current;
        try {
          await peerRef.current.setRemoteDescription(message.sdp);
          if (generation !== shareGenerationRef.current) return;
        } catch (error) {
          if (generation !== shareGenerationRef.current) return;
          toast.error(`Unable to connect to the guardian: ${error.message}`);
          stopSharing(false);
        }
        return;
      }

      if (message.type === 'share:end') {
        if (message.blockId === currentBlockIdRef.current) stopSharing(false);
        return;
      }

      if (message.type === 'share:error') {
        toast.error(message.message || 'Screen sharing could not be started.');
        if (!message.blockId || message.blockId === currentBlockIdRef.current) {
          stopSharing(false);
        }
      }
    });

    return () => {
      socket.close();
      if (socketRef.current === socket) socketRef.current = null;
      setSocketReady(false);
      stopSharing(false);
    };
  }, [stopSharing, user]);

  useEffect(() => {
    if (!user || user.role !== 'STUDENT') return undefined;

    const reportPageExit = () => {
      if (exitReportedRef.current) return;
      if (document.visibilityState === 'visible' && document.hasFocus()) return;

      exitReportedRef.current = true;
      api.post('/study-blocks/page-hidden').catch((error) => {
        toast.error(
          error.response?.data?.message || 'Unable to notify your parent about leaving the study page.'
        );
      });
    };
    const resetPageExit = () => {
      if (document.visibilityState === 'visible' && document.hasFocus()) {
        exitReportedRef.current = false;
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') reportPageExit();
      else resetPageExit();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', reportPageExit);
    window.addEventListener('focus', resetPageExit);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', reportPageExit);
      window.removeEventListener('focus', resetPageExit);
    };
  }, [user]);

  const startScreenShare = useCallback(async (blockId) => {
    if (!navigator.mediaDevices?.getDisplayMedia || !window.isSecureContext) {
      toast.error('Screen sharing requires a supported browser on HTTPS or localhost.');
      return;
    }
    if (socketRef.current?.readyState !== WebSocket.OPEN) {
      toast.error('The secure connection is not ready. Refresh and try again.');
      return;
    }
    if (currentBlockIdRef.current) {
      toast.error('Stop the current screen-sharing session before starting another.');
      return;
    }
    const iceConfig = iceConfigRef.current;
    if (iceConfig?.blockId !== blockId) {
      toast.error('Screen sharing is still being prepared. Try again in a moment.');
      return;
    }

    setShareStatus('starting');
    const generation = ++shareGenerationRef.current;
    let stream;
    try {
      const captureRequest = navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      stream = await captureRequest;
      if (generation !== shareGenerationRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      localStreamRef.current = stream;
      currentBlockIdRef.current = blockId;

      const peer = new RTCPeerConnection({
        iceServers: iceConfig.iceServers,
        iceTransportPolicy: iceConfig.iceTransportPolicy,
      });
      peerRef.current = peer;
      stream.getTracks().forEach((track) => {
        track.addEventListener('ended', () => stopSharing(), { once: true });
        peer.addTrack(track, stream);
      });
      peer.addEventListener('connectionstatechange', () => {
        if (peer.connectionState === 'connected') setShareStatus('connected');
        if (['failed', 'disconnected'].includes(peer.connectionState)) stopSharing();
      });

      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      await waitForIceGatheringComplete(peer);
      if (generation !== shareGenerationRef.current) return;
      if (!hasRelayCandidate(peer)) {
        throw new Error('No TURN relay candidate was found. Check the self-hosted TURN server configuration.');
      }

      socketRef.current.send(JSON.stringify({
        type: 'share:offer',
        blockId,
        sdp: peer.localDescription,
      }));
      setShareStatus('waiting');
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      if (generation !== shareGenerationRef.current) return;
      if (currentBlockIdRef.current === blockId) stopSharing(false);
      const message = error.name === 'NotAllowedError'
        ? 'Screen sharing was not started because browser permission was not granted.'
        : error.message || 'Unable to start screen sharing.';
      toast.error(message);
    }
  }, [stopSharing]);

  const acceptScreenShare = useCallback(async () => {
    const offer = pendingOfferRef.current;
    if (!offer || socketRef.current?.readyState !== WebSocket.OPEN) {
      toast.error('The screen-sharing request is no longer available.');
      return;
    }

    setShareStatus('connecting');
    setShareRequest(null);
    const generation = ++shareGenerationRef.current;
    try {
      const { data } = await api.get(
        `/study-blocks/${offer.blockId}/screen-share/ice-servers`
      );
      if (generation !== shareGenerationRef.current) return;
      const peer = new RTCPeerConnection({
        iceServers: data.iceServers,
        iceTransportPolicy: data.iceTransportPolicy,
      });
      peerRef.current = peer;
      currentBlockIdRef.current = offer.blockId;
      setViewingBlockId(offer.blockId);
      peer.addEventListener('track', (event) => {
        setRemoteStream(event.streams[0] || new MediaStream([event.track]));
      });
      peer.addEventListener('connectionstatechange', () => {
        if (peer.connectionState === 'connected') setShareStatus('connected');
        if (['failed', 'disconnected'].includes(peer.connectionState)) stopSharing();
      });

      await peer.setRemoteDescription(offer.sdp);
      if (generation !== shareGenerationRef.current) return;
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      if (generation !== shareGenerationRef.current) return;
      await waitForIceGatheringComplete(peer);
      if (generation !== shareGenerationRef.current) return;
      if (!hasRelayCandidate(peer)) {
        throw new Error('No TURN relay candidate was found. Check the self-hosted TURN server configuration.');
      }

      socketRef.current.send(JSON.stringify({
        type: 'share:answer',
        blockId: offer.blockId,
        sdp: peer.localDescription,
      }));
      pendingOfferRef.current = null;
      setShareRequest(null);
      setShareStatus('connecting');
    } catch (error) {
      if (generation !== shareGenerationRef.current) return;
      stopSharing(false);
      pendingOfferRef.current = offer;
      currentBlockIdRef.current = offer.blockId;
      setShareRequest(offer);
      toast.error(error.message || 'Unable to accept the screen-sharing request.');
    }
  }, [stopSharing]);

  return (
    <ScreenShareContext.Provider value={{
      socketReady,
      preparedBlockId,
      preparingBlockId,
      prepareError,
      shareStatus,
      shareRequest,
      remoteStream,
      viewingBlockId,
      prepareScreenShare,
      startScreenShare,
      acceptScreenShare,
      stopSharing,
    }}>
      {children}
    </ScreenShareContext.Provider>
  );
}

export function useScreenShare() {
  const context = useContext(ScreenShareContext);
  if (!context) throw new Error('useScreenShare must be used within ScreenShareProvider');
  return context;
}
