import { Room, RoomEvent, Track } from 'livekit-client';

/**
 * Join a Sahra room's LiveKit voice channel.
 * getToken must call POST /api/rooms/:roomId/livekit-token with the user's Sahra JWT.
 * The Sahra API remains the authority for room membership; never place LiveKit API
 * secrets in this client module.
 */
export async function connectSahraVoice({
  apiBase,
  authToken,
  roomId,
  onParticipantConnected = () => {},
  onParticipantDisconnected = () => {},
  onTrackSubscribed = () => {},
  onTrackUnsubscribed = () => {},
  onDisconnected = () => {},
  autoEnableMicrophone = false,
}) {
  if (!apiBase || !authToken || !roomId) throw new Error('VOICE_CONFIG_REQUIRED');

  const response = await fetch(
    `${apiBase.replace(/\/$/, '')}/api/rooms/${encodeURIComponent(roomId)}/livekit-token`,
    { method: 'POST', headers: { Authorization: `Bearer ${authToken}` } }
  );
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const error = new Error(body.error || 'VOICE_TOKEN_REQUEST_FAILED');
    error.status = response.status;
    throw error;
  }
  const credentials = await response.json();
  if (!credentials.serverUrl || !credentials.token) throw new Error('VOICE_TOKEN_RESPONSE_INVALID');

  const room = new Room({
    adaptiveStream: true,
    dynacast: true,
    stopLocalTrackOnUnpublish: true,
  });

  room.on(RoomEvent.ParticipantConnected, onParticipantConnected);
  room.on(RoomEvent.ParticipantDisconnected, onParticipantDisconnected);
  room.on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
    if (track.kind === Track.Kind.Audio) onTrackSubscribed(track, publication, participant);
  });
  room.on(RoomEvent.TrackUnsubscribed, (track, publication, participant) => {
    if (track.kind === Track.Kind.Audio) onTrackUnsubscribed(track, publication, participant);
  });
  room.on(RoomEvent.Disconnected, onDisconnected);

  try {
    await room.connect(credentials.serverUrl, credentials.token, { autoSubscribe: true });
    if (autoEnableMicrophone) await room.localParticipant.setMicrophoneEnabled(true);
  } catch (error) {
    await room.disconnect().catch(() => {});
    throw error;
  }

  let closed = false;
  return {
    room,
    async enableMicrophone(enabled = true) {
      if (closed) throw new Error('VOICE_ROOM_CLOSED');
      await room.localParticipant.setMicrophoneEnabled(Boolean(enabled));
    },
    async mute() {
      if (closed) return;
      await room.localParticipant.setMicrophoneEnabled(false);
    },
    async disconnect() {
      if (closed) return;
      closed = true;
      await room.disconnect();
    },
  };
}
