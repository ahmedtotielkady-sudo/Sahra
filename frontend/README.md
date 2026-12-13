# Sahra frontend voice integration

Install this package from this folder with `npm install`, then import
`connectSahraVoice` from `./src/lib/voice.js`.

Example:

```js
const voice = await connectSahraVoice({
  apiBase: import.meta.env.VITE_API_BASE,
  authToken: authTokenFromSahraLogin,
  roomId: currentRoom.id,
  onParticipantConnected: participant => console.log('joined', participant.identity),
  onParticipantDisconnected: participant => console.log('left', participant.identity),
});
await voice.enableMicrophone(true);
// On mute button:
await voice.mute();
// On leaving the room / unmount:
await voice.disconnect();
```

The browser asks for microphone permission when enabling the microphone. Always call
`disconnect()` when leaving the room and surface permission/network errors in the UI.
Do not auto-enable the microphone without a clear user action. The API token endpoint
checks room membership. The LiveKit API key and secret belong only in the backend
environment, never in Vite variables or client bundles.

This is a standalone integration module, not yet wired into the exported Sahra room
screen. The frontend export currently uses the Whacka SDK for its data/auth layer;
that layer must be migrated separately before this module can be used end-to-end.
