import { useEffect, useMemo, useRef, useState } from 'react'
import { GlobeScene } from './components/GlobeScene'
import { useRadioSession } from './hooks/useRadioSession'
import './App.css'

function useAudioPlayback(stream: MediaStream | null) {
  const ref = useRef<HTMLAudioElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || !stream) {
      if (el) el.srcObject = null
      return
    }
    el.srcObject = stream
    el.volume = 1
    void el.play().catch(() => {
      /* autoplay policy — user gesture may be required */
    })
    return () => {
      el.srcObject = null
    }
  }, [stream])
  return ref
}

export default function App() {
  const [displayName, setDisplayName] = useState(() => {
    try {
      return localStorage.getItem('stationmap-display-name') || ''
    } catch {
      return ''
    }
  })
  const [lat, setLat] = useState(1.00)
  const [lon, setLon] = useState(-1.00)

  const nameForSession = useMemo(
    () => (displayName.trim() || 'Anonymous').slice(0, 64),
    [displayName],
  )

  const {
    connected,
    peerId,
    hostPeerId,
    participants,
    error,
    listenStream,
    becomeHost,
    resignHost,
    clearError,
  } = useRadioSession(nameForSession, lat, lon)

  const audioRef = useAudioPlayback(listenStream)
  const iAmHost = peerId != null && hostPeerId === peerId

  useEffect(() => {
    try {
      localStorage.setItem('stationmap-display-name', displayName)
    } catch {
      /* ignore */
    }
  }, [displayName])

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden />
          <h1>StationMap</h1>
        </div>
        <p className="tagline">Connect to the station. Host streams; listeners tune in on the globe.</p>
      </header>

      <div className="app-body">
        <aside className="panel">
          <div className={`status ${connected ? 'on' : 'off'}`}>
            {connected ? 'Connected to station' : 'Connecting…'}
          </div>

          {error && (
            <div className="banner error" role="alert">
              {error}
              <button type="button" className="linkish" onClick={clearError}>
                Dismiss
              </button>
            </div>
          )}

          <label className="field">
            <span>Display name</span>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your name"
              maxLength={64}
            />
          </label>

          <div className="field-row">
            <label className="field">
              <span>lat</span>
              <input
                type="number"
                step="0.01"
                value={lat}
                onChange={(e) => setLat(Number(e.target.value))}
                disabled
              />
            </label>
            <label className="field">
              <span>long</span>
              <input
                type="number"
                step="0.01"
                value={lon}
                onChange={(e) => setLon(Number(e.target.value))}
                disabled
              />
            </label>
          </div>

          <div className="actions">
            {!iAmHost ? (
              <button type="button" className="btn primary" onClick={becomeHost} disabled={!connected}>
                Host stream
              </button>
            ) : (
              <button type="button" className="btn" onClick={resignHost} disabled={!connected}>
                Stop hosting
              </button>
            )}
          </div>

          <p className="hint">
            One host at a time. Listeners hear the host automatically when connected (allow microphone for hosting).
            If audio does not start, use the player below.
          </p>

          <div className={listenStream ? 'audio-bar' : 'sr-only'}>
            <span className="audio-label">Station audio</span>
            <audio ref={audioRef} controls />
          </div>

          <section className="participants">
            <h2>On the map</h2>
            <ul>
              {participants.map((p) => (
                <li key={p.peerId}>
                  <span className={p.isHost ? 'role host' : 'role'}>{p.isHost ? 'Host' : 'Listener'}</span>
                  <span className="name">{p.displayName}</span>
                  {p.peerId === peerId && <span className="you">you</span>}
                  <span className="coords">
                    {p.lat.toFixed(2)}°, {p.lon.toFixed(2)}°
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </aside>

        <main className="globe-wrap">
          <GlobeScene participants={participants} localPeerId={peerId} />
        </main>
      </div>
    </div>
  )
}
