import { useEffect, useRef, useState, useCallback } from 'react';
import {
  sendSignal,
  subscribeToSignals,
  markSignalProcessed,
  WebRTCSignal,
} from '../utils/webrtcSignaling';

const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

interface UseWebRTCProps {
  sessionId: string;
  userId: string;
  remoteUserId: string;
  isInitiator: boolean;
}

export function useWebRTC({ sessionId, userId, remoteUserId, isInitiator }: UseWebRTCProps) {
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [connectionState, setConnectionState] = useState<RTCPeerConnectionState>('new');
  const [isAudioEnabled, setIsAudioEnabled] = useState(true);
  const [isVideoEnabled, setIsVideoEnabled] = useState(true);

  const peerConnection = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pendingCandidates = useRef<RTCIceCandidateInit[]>([]);

  const initializePeerConnection = useCallback(() => {
    if (peerConnection.current) {
      return peerConnection.current;
    }

    const pc = new RTCPeerConnection(ICE_SERVERS);

    pc.onicecandidate = async (event) => {
      if (event.candidate) {
        await sendSignal(
          sessionId,
          userId,
          remoteUserId,
          'ice-candidate',
          event.candidate.toJSON()
        );
      }
    };

    pc.ontrack = (event) => {
      if (event.streams && event.streams[0]) {
        setRemoteStream(event.streams[0]);
      }
    };

    pc.onconnectionstatechange = () => {
      setConnectionState(pc.connectionState);
    };

    pc.oniceconnectionstatechange = () => {
      console.log('ICE Connection State:', pc.iceConnectionState);
    };

    peerConnection.current = pc;
    return pc;
  }, [sessionId, userId, remoteUserId]);

  const startLocalStream = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true,
      });

      localStreamRef.current = stream;
      setLocalStream(stream);

      const pc = initializePeerConnection();
      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      return stream;
    } catch (error) {
      console.error('Error accessing media devices:', error);
      throw error;
    }
  }, [initializePeerConnection]);

  const createOffer = useCallback(async () => {
    const pc = peerConnection.current;
    if (!pc) return;

    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await sendSignal(sessionId, userId, remoteUserId, 'offer', offer);
    } catch (error) {
      console.error('Error creating offer:', error);
    }
  }, [sessionId, userId, remoteUserId]);

  const handleOffer = useCallback(
    async (offer: RTCSessionDescriptionInit) => {
      const pc = peerConnection.current;
      if (!pc) return;

      try {
        await pc.setRemoteDescription(new RTCSessionDescription(offer));

        pendingCandidates.current.forEach(async (candidate) => {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(candidate));
          } catch (error) {
            console.error('Error adding pending ICE candidate:', error);
          }
        });
        pendingCandidates.current = [];

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await sendSignal(sessionId, userId, remoteUserId, 'answer', answer);
      } catch (error) {
        console.error('Error handling offer:', error);
      }
    },
    [sessionId, userId, remoteUserId]
  );

  const handleAnswer = useCallback(async (answer: RTCSessionDescriptionInit) => {
    const pc = peerConnection.current;
    if (!pc) return;

    try {
      await pc.setRemoteDescription(new RTCSessionDescription(answer));

      pendingCandidates.current.forEach(async (candidate) => {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (error) {
          console.error('Error adding pending ICE candidate:', error);
        }
      });
      pendingCandidates.current = [];
    } catch (error) {
      console.error('Error handling answer:', error);
    }
  }, []);

  const handleIceCandidate = useCallback(async (candidate: RTCIceCandidateInit) => {
    const pc = peerConnection.current;
    if (!pc) return;

    try {
      if (pc.remoteDescription) {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } else {
        pendingCandidates.current.push(candidate);
      }
    } catch (error) {
      console.error('Error handling ICE candidate:', error);
    }
  }, []);

  const toggleAudio = useCallback(() => {
    if (localStreamRef.current) {
      const audioTracks = localStreamRef.current.getAudioTracks();
      audioTracks.forEach((track) => {
        track.enabled = !track.enabled;
      });
      setIsAudioEnabled((prev) => !prev);
    }
  }, []);

  const toggleVideo = useCallback(() => {
    if (localStreamRef.current) {
      const videoTracks = localStreamRef.current.getVideoTracks();
      videoTracks.forEach((track) => {
        track.enabled = !track.enabled;
      });
      setIsVideoEnabled((prev) => !prev);
    }
  }, []);

  const endCall = useCallback(() => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
    }

    if (peerConnection.current) {
      peerConnection.current.close();
      peerConnection.current = null;
    }

    setLocalStream(null);
    setRemoteStream(null);
    setConnectionState('closed');
  }, []);

  useEffect(() => {
    const handleSignal = async (signal: WebRTCSignal) => {
      if (signal.signal_type === 'offer') {
        await handleOffer(signal.signal_data as RTCSessionDescriptionInit);
      } else if (signal.signal_type === 'answer') {
        await handleAnswer(signal.signal_data as RTCSessionDescriptionInit);
      } else if (signal.signal_type === 'ice-candidate') {
        await handleIceCandidate(signal.signal_data as RTCIceCandidateInit);
      }

      await markSignalProcessed(signal.id);
    };

    const unsubscribe = subscribeToSignals(sessionId, userId, handleSignal);

    return () => {
      unsubscribe();
    };
  }, [sessionId, userId, handleOffer, handleAnswer, handleIceCandidate]);

  useEffect(() => {
    const initialize = async () => {
      await startLocalStream();

      if (isInitiator) {
        setTimeout(() => {
          createOffer();
        }, 1000);
      }
    };

    initialize();

    return () => {
      endCall();
    };
  }, []);

  return {
    localStream,
    remoteStream,
    connectionState,
    isAudioEnabled,
    isVideoEnabled,
    toggleAudio,
    toggleVideo,
    endCall,
  };
}
