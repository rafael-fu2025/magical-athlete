import { useCallback, useEffect, useRef, useState } from 'react';
import { getSocket } from './socket';

export interface VoicePeerInfo {
  socketId: string;
  playerId: string;
  playerName: string;
  muted: boolean;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

export function useVoiceChat(active: boolean) {
  const [joined, setJoined] = useState(false);
  const [muted, setMuted] = useState(false);
  const [peers, setPeers] = useState<VoicePeerInfo[]>([]);
  const [error, setError] = useState<string | null>(null);

  const localStreamRef = useRef<MediaStream | null>(null);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const audiosRef = useRef<Map<string, HTMLAudioElement>>(new Map());

  const cleanup = useCallback(() => {
    for (const pc of pcsRef.current.values()) pc.close();
    pcsRef.current.clear();
    for (const audio of audiosRef.current.values()) {
      audio.pause();
      audio.srcObject = null;
    }
    audiosRef.current.clear();
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    setJoined(false);
    setMuted(false);
  }, []);

  const createPeerConnection = useCallback((remoteSocketId: string, initiator: boolean) => {
    const socket = getSocket();
    const existing = pcsRef.current.get(remoteSocketId);
    if (existing) return existing;

    const pc = new RTCPeerConnection(RTC_CONFIG);
    pcsRef.current.set(remoteSocketId, pc);

    localStreamRef.current?.getTracks().forEach((track) => {
      pc.addTrack(track, localStreamRef.current!);
    });

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        socket.emit('VOICE_SIGNAL', { toSocketId: remoteSocketId, data: { candidate: e.candidate } });
      }
    };

    pc.ontrack = (e) => {
      const stream = e.streams[0];
      if (!stream) return;
      let audio = audiosRef.current.get(remoteSocketId);
      if (!audio) {
        audio = new Audio();
        audio.autoplay = true;
        audiosRef.current.set(remoteSocketId, audio);
      }
      audio.srcObject = stream;
    };

    if (initiator) {
      void pc.createOffer().then(async (offer) => {
        await pc.setLocalDescription(offer);
        socket.emit('VOICE_SIGNAL', { toSocketId: remoteSocketId, data: { sdp: pc.localDescription } });
      });
    }

    return pc;
  }, []);

  useEffect(() => {
    if (!active) {
      cleanup();
      return;
    }
    const socket = getSocket();

    const onPeers = (payload: { peers: VoicePeerInfo[] }) => {
      setPeers(payload.peers);
      if (!localStreamRef.current) return;
      const myId = socket.id;
      for (const peer of payload.peers) {
        if (peer.socketId !== myId && !pcsRef.current.has(peer.socketId) && myId && myId < peer.socketId) {
          createPeerConnection(peer.socketId, true);
        }
      }
    };

    const onSignal = async (payload: { fromSocketId: string; data: { sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit } }) => {
      if (!localStreamRef.current) return;
      const pc = createPeerConnection(payload.fromSocketId, false);
      if (payload.data.sdp) {
        await pc.setRemoteDescription(new RTCSessionDescription(payload.data.sdp));
        if (payload.data.sdp.type === 'offer') {
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          socket.emit('VOICE_SIGNAL', { toSocketId: payload.fromSocketId, data: { sdp: pc.localDescription } });
        }
      } else if (payload.data.candidate) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(payload.data.candidate));
        } catch {
          // ignore late candidate
        }
      }
    };

    socket.on('VOICE_PEERS', onPeers);
    socket.on('VOICE_SIGNAL', onSignal);
    return () => {
      socket.off('VOICE_PEERS', onPeers);
      socket.off('VOICE_SIGNAL', onSignal);
    };
  }, [active, cleanup, createPeerConnection]);

  const joinVoice = useCallback(async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      localStreamRef.current = stream;
      setJoined(true);
      getSocket().emit('VOICE_JOIN');
    } catch {
      setError('Mic permission denied.');
    }
  }, []);

  const leaveVoice = useCallback(() => {
    getSocket().emit('VOICE_LEAVE');
    cleanup();
  }, [cleanup]);

  const toggleMute = useCallback(() => {
    const next = !muted;
    setMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    getSocket().emit('VOICE_MUTE_STATE', { muted: next });
  }, [muted]);

  return { joined, muted, peers, error, joinVoice, leaveVoice, toggleMute };
}
