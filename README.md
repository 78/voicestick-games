# VoiceStick Games

Open web games lobby for 6-axis VoiceStick devices (such as StickS3), powered by GitHub Pages and the open VoiceStick local WebSocket interface (`ws://127.0.0.1:47892`).

- **Live Lobby**: https://78.github.io/voicestick-games/
- **Main Repository & Open Protocol**: https://github.com/78/voicestick

## How It Works

1. Start the **VoiceStick** desktop app (`0.5.0+`) and connect one or two 6-axis devices (e.g. StickS3).
2. Open the lobby in **Google Chrome** or **Microsoft Edge**.
3. On first visit, approve the website in the desktop VoiceStick authorization dialog (only 6-axis IMU & button events are shared; microphone audio and firmware settings are never exposed).
4. In the lobby, your devices remain available for voice dictation. Once you enter a game, the game requests 1 or 2 devices (`racket`, or `leftHand` + `rightHand`) and releases them when you return to the lobby.

## Adding New Games (Local or External OSS)

Add an entry to [`games.json`](./games.json). Large games with heavy 3D/audio assets can be hosted on external HTTPS storage (such as Aliyun OSS / CDN) and referenced by URL in `games.json`, keeping this repository lightweight.
