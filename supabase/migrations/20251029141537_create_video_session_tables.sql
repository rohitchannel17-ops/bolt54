/*
  # Video Session and WebRTC Signaling Tables

  ## Overview
  This migration creates the necessary tables for managing video therapy sessions
  and WebRTC signaling between patients and therapists.

  ## New Tables
  
  ### 1. `video_sessions`
  Stores active and historical video therapy sessions
  - `id` (uuid, primary key) - Unique session identifier
  - `appointment_id` (uuid, nullable) - Reference to appointment if scheduled
  - `therapist_id` (uuid) - Reference to therapist user
  - `patient_id` (uuid) - Reference to patient user
  - `status` (text) - Session status: 'waiting', 'active', 'ended'
  - `started_at` (timestamptz) - When session started
  - `ended_at` (timestamptz, nullable) - When session ended
  - `created_at` (timestamptz) - Record creation time

  ### 2. `webrtc_signals`
  Stores WebRTC signaling messages for peer connection establishment
  - `id` (uuid, primary key) - Unique signal identifier
  - `session_id` (uuid) - Reference to video session
  - `sender_id` (uuid) - User sending the signal
  - `receiver_id` (uuid) - User receiving the signal
  - `signal_type` (text) - Type: 'offer', 'answer', 'ice-candidate'
  - `signal_data` (jsonb) - The actual WebRTC signal payload
  - `created_at` (timestamptz) - When signal was created
  - `processed` (boolean) - Whether signal has been consumed

  ### 3. `session_messages`
  Stores text chat messages during video sessions
  - `id` (uuid, primary key) - Unique message identifier
  - `session_id` (uuid) - Reference to video session
  - `sender_id` (uuid) - User who sent the message
  - `message` (text) - Message content
  - `created_at` (timestamptz) - When message was sent

  ## Security
  - RLS enabled on all tables
  - Therapists and patients can only access their own sessions
  - Users can only send/receive signals for their sessions
  - Messages are only visible to session participants
*/

-- Create video_sessions table
CREATE TABLE IF NOT EXISTS video_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id uuid,
  therapist_id uuid NOT NULL,
  patient_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'waiting',
  started_at timestamptz DEFAULT now(),
  ended_at timestamptz,
  created_at timestamptz DEFAULT now(),
  CONSTRAINT valid_status CHECK (status IN ('waiting', 'active', 'ended'))
);

-- Create webrtc_signals table
CREATE TABLE IF NOT EXISTS webrtc_signals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES video_sessions(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL,
  receiver_id uuid NOT NULL,
  signal_type text NOT NULL,
  signal_data jsonb NOT NULL,
  processed boolean DEFAULT false,
  created_at timestamptz DEFAULT now(),
  CONSTRAINT valid_signal_type CHECK (signal_type IN ('offer', 'answer', 'ice-candidate'))
);

-- Create session_messages table
CREATE TABLE IF NOT EXISTS session_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES video_sessions(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL,
  message text NOT NULL,
  created_at timestamptz DEFAULT now()
);

-- Enable RLS
ALTER TABLE video_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE webrtc_signals ENABLE ROW LEVEL SECURITY;
ALTER TABLE session_messages ENABLE ROW LEVEL SECURITY;

-- RLS Policies for video_sessions

CREATE POLICY "Users can view their own sessions"
  ON video_sessions FOR SELECT
  TO authenticated
  USING (auth.uid() = therapist_id OR auth.uid() = patient_id);

CREATE POLICY "Users can create sessions they participate in"
  ON video_sessions FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = therapist_id OR auth.uid() = patient_id);

CREATE POLICY "Users can update their own sessions"
  ON video_sessions FOR UPDATE
  TO authenticated
  USING (auth.uid() = therapist_id OR auth.uid() = patient_id)
  WITH CHECK (auth.uid() = therapist_id OR auth.uid() = patient_id);

-- RLS Policies for webrtc_signals

CREATE POLICY "Users can view signals for their sessions"
  ON webrtc_signals FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM video_sessions
      WHERE video_sessions.id = webrtc_signals.session_id
      AND (video_sessions.therapist_id = auth.uid() OR video_sessions.patient_id = auth.uid())
    )
  );

CREATE POLICY "Users can send signals in their sessions"
  ON webrtc_signals FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = sender_id AND
    EXISTS (
      SELECT 1 FROM video_sessions
      WHERE video_sessions.id = webrtc_signals.session_id
      AND (video_sessions.therapist_id = auth.uid() OR video_sessions.patient_id = auth.uid())
    )
  );

CREATE POLICY "Users can update signals they receive"
  ON webrtc_signals FOR UPDATE
  TO authenticated
  USING (auth.uid() = receiver_id)
  WITH CHECK (auth.uid() = receiver_id);

-- RLS Policies for session_messages

CREATE POLICY "Users can view messages in their sessions"
  ON session_messages FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM video_sessions
      WHERE video_sessions.id = session_messages.session_id
      AND (video_sessions.therapist_id = auth.uid() OR video_sessions.patient_id = auth.uid())
    )
  );

CREATE POLICY "Users can send messages in their sessions"
  ON session_messages FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = sender_id AND
    EXISTS (
      SELECT 1 FROM video_sessions
      WHERE video_sessions.id = session_messages.session_id
      AND (video_sessions.therapist_id = auth.uid() OR video_sessions.patient_id = auth.uid())
    )
  );

-- Create indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_video_sessions_therapist ON video_sessions(therapist_id);
CREATE INDEX IF NOT EXISTS idx_video_sessions_patient ON video_sessions(patient_id);
CREATE INDEX IF NOT EXISTS idx_video_sessions_status ON video_sessions(status);
CREATE INDEX IF NOT EXISTS idx_webrtc_signals_session ON webrtc_signals(session_id);
CREATE INDEX IF NOT EXISTS idx_webrtc_signals_receiver ON webrtc_signals(receiver_id);
CREATE INDEX IF NOT EXISTS idx_webrtc_signals_processed ON webrtc_signals(processed);
CREATE INDEX IF NOT EXISTS idx_session_messages_session ON session_messages(session_id);
CREATE INDEX IF NOT EXISTS idx_session_messages_created ON session_messages(created_at);