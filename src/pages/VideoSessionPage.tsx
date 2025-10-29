import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Video, VideoOff, Mic, MicOff, Phone,
  MessageSquare, Users, Clock, Camera,
  Maximize, Minimize
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import toast from 'react-hot-toast';
import { trackSessionComplete } from '../utils/analyticsManager';
import { useWebRTC } from '../hooks/useWebRTC';
import {
  createVideoSession,
  getVideoSession,
  updateSessionStatus,
  sendChatMessage,
  getSessionMessages,
  subscribeToMessages,
  SessionMessage,
} from '../utils/webrtcSignaling';

function VideoSessionPage() {
  const { sessionId } = useParams();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const { theme } = useTheme();
  const navigate = useNavigate();

  const [session, setSession] = useState<any>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [sessionTime, setSessionTime] = useState(0);
  const [isSessionActive, setIsSessionActive] = useState(false);
  const [chatMessages, setChatMessages] = useState<SessionMessage[]>([]);
  const [chatMessage, setChatMessage] = useState('');
  const [remoteUserName, setRemoteUserName] = useState('');

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const remoteUserId = searchParams.get('remoteUserId') || '';
  const isInitiator = searchParams.get('initiator') === 'true';

  const {
    localStream,
    remoteStream,
    connectionState,
    isAudioEnabled,
    isVideoEnabled,
    toggleAudio,
    toggleVideo,
    endCall,
  } = useWebRTC({
    sessionId: sessionId || '',
    userId: user?.id || '',
    remoteUserId,
    isInitiator,
  });

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  useEffect(() => {
    const initializeSession = async () => {
      if (!sessionId || !user?.id) return;

      let videoSession = await getVideoSession(sessionId);

      if (!videoSession && isInitiator) {
        videoSession = await createVideoSession(
          user.role === 'therapist' ? user.id : remoteUserId,
          user.role === 'patient' ? user.id : remoteUserId
        );

        if (videoSession) {
          navigate(`/video-session/${videoSession.id}?remoteUserId=${remoteUserId}&initiator=true`, { replace: true });
        }
      }

      if (videoSession) {
        setSession(videoSession);
        setIsSessionActive(true);
        await updateSessionStatus(sessionId, 'active');

        const remoteId = videoSession.therapist_id === user.id
          ? videoSession.patient_id
          : videoSession.therapist_id;

        setRemoteUserName(user.role === 'therapist' ? 'Patient' : 'Therapist');

        const messages = await getSessionMessages(sessionId);
        setChatMessages(messages);

        toast.success('Video session started!');
      } else {
        toast.error('Session not found');
        navigate('/dashboard');
      }
    };

    initializeSession();
  }, [sessionId, user, remoteUserId, isInitiator, navigate]);

  useEffect(() => {
    if (!sessionId) return;

    const unsubscribe = subscribeToMessages(sessionId, (message) => {
      setChatMessages((prev) => [...prev, message]);
    });

    return unsubscribe;
  }, [sessionId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isSessionActive) {
      interval = setInterval(() => {
        setSessionTime((prev) => prev + 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isSessionActive]);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const handleToggleAudio = () => {
    toggleAudio();
    toast.success(isAudioEnabled ? 'Microphone muted' : 'Microphone unmuted');
  };

  const handleToggleVideo = () => {
    toggleVideo();
    toast.success(isVideoEnabled ? 'Camera turned off' : 'Camera turned on');
  };

  const handleEndSession = async () => {
    setIsSessionActive(false);
    endCall();

    if (sessionId) {
      await updateSessionStatus(sessionId, 'ended');
    }

    if (session) {
      trackSessionComplete({
        patientId: session.patient_id,
        therapistId: session.therapist_id,
        sessionType: 'video',
        duration: sessionTime,
        rating: 5,
      });
    }

    toast.success('Session ended successfully!');
    navigate('/dashboard');
  };

  const handleSendChatMessage = async () => {
    if (!chatMessage.trim() || !sessionId || !user?.id) return;

    const success = await sendChatMessage(sessionId, user.id, chatMessage);

    if (success) {
      setChatMessage('');
    } else {
      toast.error('Failed to send message');
    }
  };

  if (!session) {
    return (
      <div className={`h-screen flex items-center justify-center ${
        theme === 'dark' ? 'bg-gray-900' : 'bg-gray-100'
      }`}>
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto mb-4"></div>
          <p className={theme === 'dark' ? 'text-white' : 'text-gray-800'}>
            Loading session...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={`h-screen flex flex-col ${
      theme === 'dark' ? 'bg-gray-900' : 'bg-gray-100'
    }`}>
      <div className={`p-4 border-b ${
        theme === 'dark' ? 'border-gray-700 bg-gray-800' : 'border-gray-200 bg-white'
      } shadow-lg`}>
        <div className="flex items-center justify-between">
          <div>
            <h1 className={`text-xl font-bold ${
              theme === 'dark' ? 'text-white' : 'text-gray-800'
            }`}>
              Video Therapy Session
            </h1>
            <p className={`text-sm ${
              theme === 'dark' ? 'text-gray-400' : 'text-gray-600'
            }`}>
              {remoteUserName}
            </p>
          </div>
          <div className="flex items-center space-x-4">
            <div className={`px-3 py-1 rounded-full ${
              connectionState === 'connected'
                ? theme === 'dark' ? 'bg-green-900/50 text-green-300' : 'bg-green-100 text-green-800'
                : theme === 'dark' ? 'bg-yellow-900/50 text-yellow-300' : 'bg-yellow-100 text-yellow-800'
            }`}>
              <Clock className="w-4 h-4 inline mr-1" />
              {formatTime(sessionTime)}
            </div>
            <button
              onClick={handleEndSession}
              className="px-4 py-2 bg-red-500 text-white rounded-lg hover:bg-red-600 transition-colors"
            >
              End Session
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        <div className="flex-1 p-4 flex flex-col">
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 gap-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              className={`relative rounded-2xl overflow-hidden shadow-lg ${
                theme === 'dark' ? 'bg-gray-800' : 'bg-gray-200'
              }`}
            >
              {remoteStream ? (
                <video
                  ref={remoteVideoRef}
                  autoPlay
                  playsInline
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="text-center">
                    <div className={`w-24 h-24 ${
                      theme === 'dark' ? 'bg-gray-700' : 'bg-gray-300'
                    } rounded-full flex items-center justify-center mx-auto mb-4`}>
                      <Users className={`w-12 h-12 ${
                        theme === 'dark' ? 'text-gray-500' : 'text-gray-600'
                      }`} />
                    </div>
                    <p className={`text-lg font-semibold ${
                      theme === 'dark' ? 'text-white' : 'text-gray-800'
                    }`}>
                      {remoteUserName}
                    </p>
                    <p className={`text-sm ${
                      theme === 'dark' ? 'text-gray-400' : 'text-gray-600'
                    }`}>
                      {connectionState === 'connecting' ? 'Connecting...' : 'Waiting to connect...'}
                    </p>
                  </div>
                </div>
              )}
              <div className="absolute top-4 left-4">
                <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                  theme === 'dark' ? 'bg-gray-900/80 text-white' : 'bg-white/80 text-gray-800'
                }`}>
                  {remoteUserName}
                </span>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.1 }}
              className={`relative rounded-2xl overflow-hidden shadow-lg ${
                theme === 'dark' ? 'bg-gray-800' : 'bg-gray-200'
              }`}
            >
              {localStream && isVideoEnabled ? (
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover mirror"
                  style={{ transform: 'scaleX(-1)' }}
                />
              ) : (
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="text-center">
                    <div className={`w-20 h-20 ${
                      theme === 'dark' ? 'bg-gray-700' : 'bg-gray-300'
                    } rounded-full flex items-center justify-center mx-auto mb-3`}>
                      <Camera className={`w-10 h-10 ${
                        theme === 'dark' ? 'text-gray-500' : 'text-gray-600'
                      }`} />
                    </div>
                    <p className={`font-semibold ${
                      theme === 'dark' ? 'text-white' : 'text-gray-800'
                    }`}>
                      You
                    </p>
                    <p className={`text-sm ${
                      theme === 'dark' ? 'text-gray-400' : 'text-gray-600'
                    }`}>
                      Camera Off
                    </p>
                  </div>
                </div>
              )}
              <div className="absolute top-4 left-4">
                <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                  theme === 'dark' ? 'bg-gray-900/80 text-white' : 'bg-white/80 text-gray-800'
                }`}>
                  You
                </span>
              </div>
            </motion.div>
          </div>

          <div className="flex items-center justify-center space-x-4 mt-6">
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={handleToggleAudio}
              className={`p-4 rounded-full shadow-lg transition-all duration-300 ${
                isAudioEnabled
                  ? theme === 'dark' ? 'bg-gray-700 text-white' : 'bg-gray-200 text-gray-800'
                  : 'bg-red-500 text-white'
              }`}
            >
              {isAudioEnabled ? <Mic className="w-6 h-6" /> : <MicOff className="w-6 h-6" />}
            </motion.button>

            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={handleToggleVideo}
              className={`p-4 rounded-full shadow-lg transition-all duration-300 ${
                isVideoEnabled
                  ? theme === 'dark' ? 'bg-gray-700 text-white' : 'bg-gray-200 text-gray-800'
                  : 'bg-red-500 text-white'
              }`}
            >
              {isVideoEnabled ? <Video className="w-6 h-6" /> : <VideoOff className="w-6 h-6" />}
            </motion.button>

            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={handleEndSession}
              className="p-4 rounded-full bg-red-500 text-white shadow-lg hover:bg-red-600 transition-all duration-300"
            >
              <Phone className="w-6 h-6" />
            </motion.button>

            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => setIsFullscreen(!isFullscreen)}
              className={`p-4 rounded-full shadow-lg transition-all duration-300 ${
                theme === 'dark'
                  ? 'bg-gray-700 text-white hover:bg-gray-600'
                  : 'bg-gray-200 text-gray-800 hover:bg-gray-300'
              }`}
            >
              {isFullscreen ? <Minimize className="w-6 h-6" /> : <Maximize className="w-6 h-6" />}
            </motion.button>
          </div>
        </div>

        <div className={`w-80 border-l ${
          theme === 'dark' ? 'border-gray-700 bg-gray-800' : 'border-gray-200 bg-white'
        } flex flex-col`}>
          <div className="p-4 border-b border-gray-200 dark:border-gray-700">
            <h3 className={`font-semibold ${
              theme === 'dark' ? 'text-white' : 'text-gray-800'
            }`}>
              Session Chat
            </h3>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {chatMessages.map((message) => (
              <div
                key={message.id}
                className={`p-3 rounded-lg ${
                  message.sender_id === user?.id
                    ? 'bg-blue-500 text-white ml-4'
                    : theme === 'dark'
                    ? 'bg-gray-700 text-gray-200 mr-4'
                    : 'bg-gray-100 text-gray-800 mr-4'
                }`}
              >
                <p className="text-sm">{message.message}</p>
                <p className="text-xs mt-1 opacity-70">
                  {new Date(message.created_at).toLocaleTimeString()}
                </p>
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>

          <div className="p-4 border-t border-gray-200 dark:border-gray-700">
            <div className="flex space-x-2">
              <input
                type="text"
                value={chatMessage}
                onChange={(e) => setChatMessage(e.target.value)}
                onKeyPress={(e) => e.key === 'Enter' && handleSendChatMessage()}
                placeholder="Type a message..."
                className={`flex-1 px-3 py-2 rounded-lg border ${
                  theme === 'dark'
                    ? 'bg-gray-700 border-gray-600 text-white placeholder-gray-400'
                    : 'bg-white border-gray-300 text-gray-900 placeholder-gray-500'
                } focus:outline-none focus:ring-2 focus:ring-blue-500`}
              />
              <button
                onClick={handleSendChatMessage}
                className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors"
              >
                <MessageSquare className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default VideoSessionPage;
