import { supabase } from '../lib/supabase';

export interface WebRTCSignal {
  id: string;
  session_id: string;
  sender_id: string;
  receiver_id: string;
  signal_type: 'offer' | 'answer' | 'ice-candidate';
  signal_data: RTCSessionDescriptionInit | RTCIceCandidateInit;
  processed: boolean;
  created_at: string;
}

export interface VideoSession {
  id: string;
  appointment_id?: string;
  therapist_id: string;
  patient_id: string;
  status: 'waiting' | 'active' | 'ended';
  started_at: string;
  ended_at?: string;
  created_at: string;
}

export interface SessionMessage {
  id: string;
  session_id: string;
  sender_id: string;
  message: string;
  created_at: string;
}

export async function createVideoSession(
  therapistId: string,
  patientId: string,
  appointmentId?: string
): Promise<VideoSession | null> {
  const { data, error } = await supabase
    .from('video_sessions')
    .insert({
      therapist_id: therapistId,
      patient_id: patientId,
      appointment_id: appointmentId,
      status: 'waiting',
    })
    .select()
    .single();

  if (error) {
    console.error('Error creating video session:', error);
    return null;
  }

  return data;
}

export async function getVideoSession(sessionId: string): Promise<VideoSession | null> {
  const { data, error } = await supabase
    .from('video_sessions')
    .select('*')
    .eq('id', sessionId)
    .single();

  if (error) {
    console.error('Error fetching video session:', error);
    return null;
  }

  return data;
}

export async function updateSessionStatus(
  sessionId: string,
  status: 'waiting' | 'active' | 'ended'
): Promise<boolean> {
  const updates: any = { status };

  if (status === 'active') {
    updates.started_at = new Date().toISOString();
  } else if (status === 'ended') {
    updates.ended_at = new Date().toISOString();
  }

  const { error } = await supabase
    .from('video_sessions')
    .update(updates)
    .eq('id', sessionId);

  if (error) {
    console.error('Error updating session status:', error);
    return false;
  }

  return true;
}

export async function sendSignal(
  sessionId: string,
  senderId: string,
  receiverId: string,
  signalType: 'offer' | 'answer' | 'ice-candidate',
  signalData: RTCSessionDescriptionInit | RTCIceCandidateInit
): Promise<boolean> {
  const { error } = await supabase
    .from('webrtc_signals')
    .insert({
      session_id: sessionId,
      sender_id: senderId,
      receiver_id: receiverId,
      signal_type: signalType,
      signal_data: signalData,
    });

  if (error) {
    console.error('Error sending signal:', error);
    return false;
  }

  return true;
}

export async function getUnprocessedSignals(
  sessionId: string,
  receiverId: string
): Promise<WebRTCSignal[]> {
  const { data, error } = await supabase
    .from('webrtc_signals')
    .select('*')
    .eq('session_id', sessionId)
    .eq('receiver_id', receiverId)
    .eq('processed', false)
    .order('created_at', { ascending: true });

  if (error) {
    console.error('Error fetching signals:', error);
    return [];
  }

  return data || [];
}

export async function markSignalProcessed(signalId: string): Promise<boolean> {
  const { error } = await supabase
    .from('webrtc_signals')
    .update({ processed: true })
    .eq('id', signalId);

  if (error) {
    console.error('Error marking signal as processed:', error);
    return false;
  }

  return true;
}

export function subscribeToSignals(
  sessionId: string,
  receiverId: string,
  onSignal: (signal: WebRTCSignal) => void
) {
  const channel = supabase
    .channel(`webrtc_signals:${sessionId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'webrtc_signals',
        filter: `session_id=eq.${sessionId}`,
      },
      (payload) => {
        const signal = payload.new as WebRTCSignal;
        if (signal.receiver_id === receiverId && !signal.processed) {
          onSignal(signal);
        }
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

export async function sendChatMessage(
  sessionId: string,
  senderId: string,
  message: string
): Promise<boolean> {
  const { error } = await supabase
    .from('session_messages')
    .insert({
      session_id: sessionId,
      sender_id: senderId,
      message,
    });

  if (error) {
    console.error('Error sending chat message:', error);
    return false;
  }

  return true;
}

export async function getSessionMessages(sessionId: string): Promise<SessionMessage[]> {
  const { data, error } = await supabase
    .from('session_messages')
    .select('*')
    .eq('session_id', sessionId)
    .order('created_at', { ascending: true });

  if (error) {
    console.error('Error fetching messages:', error);
    return [];
  }

  return data || [];
}

export function subscribeToMessages(
  sessionId: string,
  onMessage: (message: SessionMessage) => void
) {
  const channel = supabase
    .channel(`session_messages:${sessionId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'session_messages',
        filter: `session_id=eq.${sessionId}`,
      },
      (payload) => {
        onMessage(payload.new as SessionMessage);
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}
