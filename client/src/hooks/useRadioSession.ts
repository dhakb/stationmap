import { useCallback, useEffect, useRef, useState } from 'react'
import type { ClientMessage, Participant, ServerMessage } from '../lib/signaling'

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
}

function wsUrl(): string {
  const env = import.meta.env.VITE_WS_URL as string | undefined
  if (env) return env
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  const host = window.location.hostname || 'localhost'
  const port = import.meta.env.DEV ? ':3847' : ''
  return `${proto}//${host}${port}`
}

export function useRadioSession(displayName: string, lat: number, lon: number) {
  const propsRef = useRef({ displayName, lat, lon })

  const [connected, setConnected] = useState(false)
  const [peerId, setPeerId] = useState<string | null>(null)
  const [hostPeerId, setHostPeerId] = useState<string | null>(null)
  const [participants, setParticipants] = useState<Participant[]>([])
  const [error, setError] = useState<string | null>(null)
  const [listenStream, setListenStream] = useState<MediaStream | null>(null)

  const peerIdRef = useRef<string | null>(null)
  const hostPeerIdRef = useRef<string | null>(null)
  const participantsRef = useRef<Participant[]>([])

  const wsRef = useRef<WebSocket | null>(null)
  const localStreamRef = useRef<MediaStream | null>(null)
  const hostPeersRef = useRef<Map<string, RTCPeerConnection>>(new Map())
  const listenerPcRef = useRef<RTCPeerConnection | null>(null)

  const send = useCallback((msg: ClientMessage) => {
    const w = wsRef.current
    if (w?.readyState === WebSocket.OPEN) w.send(JSON.stringify(msg))
  }, [])

  const closeAllHostPeers = useCallback(() => {
    for (const pc of hostPeersRef.current.values()) {
      pc.close()
    }
    hostPeersRef.current.clear()
  }, [])

  const closeListenerPc = useCallback(() => {
    listenerPcRef.current?.close()
    listenerPcRef.current = null
    setListenStream(null)
  }, [])

  const stopLocalStream = useCallback(() => {
    localStreamRef.current?.getTracks().forEach((t) => t.stop())
    localStreamRef.current = null
  }, [])

  const connectToListener = useCallback(
    async (listenerPeerId: string, stream: MediaStream) => {
      if (hostPeersRef.current.has(listenerPeerId)) return

      const pc = new RTCPeerConnection(ICE_SERVERS)
      hostPeersRef.current.set(listenerPeerId, pc)

      stream.getTracks().forEach((track) => pc.addTrack(track, stream))

      pc.onicecandidate = (ev) => {
        send({
          type: 'ice-candidate',
          to: listenerPeerId,
          candidate: ev.candidate ? ev.candidate.toJSON() : null,
        })
      }

      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      send({ type: 'webrtc-offer', to: listenerPeerId, sdp: offer.sdp ?? '' })
    },
    [send],
  )

  const ensureHostConnections = useCallback(
    async (myId: string, listeners: Participant[], stream: MediaStream) => {
      for (const p of listeners) {
        if (p.peerId === myId || p.isHost) continue
        await connectToListener(p.peerId, stream)
      }
    },
    [connectToListener],
  )

  useEffect(() => {
    propsRef.current = { displayName, lat, lon }
  }, [displayName, lat, lon])

  useEffect(() => {
    participantsRef.current = participants
  }, [participants])

  useEffect(() => {
    hostPeerIdRef.current = hostPeerId
  }, [hostPeerId])

  useEffect(() => {
    const url = wsUrl()
    const ws = new WebSocket(url)
    wsRef.current = ws

    const handleMessage = async (raw: ServerMessage) => {
      const myId = peerIdRef.current

      switch (raw.type) {
        case 'welcome': {
          peerIdRef.current = raw.peerId
          hostPeerIdRef.current = raw.hostPeerId
          setPeerId(raw.peerId)
          setHostPeerId(raw.hostPeerId)
          setParticipants(raw.participants)
          break
        }
        case 'participant-joined': {
          setParticipants((prev) => {
            const next = [...prev.filter((p) => p.peerId !== raw.participant.peerId), raw.participant]
            participantsRef.current = next
            return next
          })
          if (
            myId &&
            hostPeerIdRef.current === myId &&
            localStreamRef.current &&
            !raw.participant.isHost &&
            raw.participant.peerId !== myId
          ) {
            await connectToListener(raw.participant.peerId, localStreamRef.current)
          }
          break
        }
        case 'participant-left': {
          setParticipants((prev) => {
            const next = prev.filter((p) => p.peerId !== raw.peerId)
            participantsRef.current = next
            return next
          })
          const hostPc = hostPeersRef.current.get(raw.peerId)
          if (hostPc) {
            hostPc.close()
            hostPeersRef.current.delete(raw.peerId)
          }
          break
        }
        case 'participant-updated': {
          setParticipants((prev) => {
            const next = prev.map((p) => (p.peerId === raw.participant.peerId ? raw.participant : p))
            participantsRef.current = next
            return next
          })
          break
        }
        case 'host-changed': {
          hostPeerIdRef.current = raw.hostPeerId
          setHostPeerId(raw.hostPeerId)
          setParticipants(raw.participants)
          participantsRef.current = raw.participants
          closeListenerPc()
          closeAllHostPeers()
          stopLocalStream()

          const iAmHost = myId && raw.hostPeerId === myId
          if (iAmHost) {
            try {
              const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
              localStreamRef.current = stream
              await ensureHostConnections(myId, raw.participants, stream)
            } catch (e) {
              setError(e instanceof Error ? e.message : 'Microphone access denied')
            }
          }
          break
        }
        case 'webrtc-offer': {
          if (!myId || raw.from === myId) break
          if (raw.from !== hostPeerIdRef.current) break

          closeListenerPc()
          const pc = new RTCPeerConnection(ICE_SERVERS)
          listenerPcRef.current = pc

          pc.ontrack = (ev) => {
            if (ev.streams[0]) setListenStream(ev.streams[0])
          }
          pc.onicecandidate = (ev) => {
            send({
              type: 'ice-candidate',
              to: raw.from,
              candidate: ev.candidate ? ev.candidate.toJSON() : null,
            })
          }

          await pc.setRemoteDescription({ type: 'offer', sdp: raw.sdp })
          const answer = await pc.createAnswer()
          await pc.setLocalDescription(answer)
          send({ type: 'webrtc-answer', to: raw.from, sdp: answer.sdp ?? '' })
          break
        }
        case 'webrtc-answer': {
          const pc = hostPeersRef.current.get(raw.from)
          if (pc) await pc.setRemoteDescription({ type: 'answer', sdp: raw.sdp })
          break
        }
        case 'ice-candidate': {
          if (raw.candidate === undefined) break
          const hostPc = hostPeersRef.current.get(raw.from)
          if (hostPc && raw.candidate) {
            try {
              await hostPc.addIceCandidate(raw.candidate)
            } catch {
              /* ignore */
            }
            break
          }
          const lpc = listenerPcRef.current
          const hostId = hostPeerIdRef.current
          if (lpc && raw.from === hostId && raw.candidate) {
            try {
              await lpc.addIceCandidate(raw.candidate)
            } catch {
              /* ignore */
            }
          }
          break
        }
        case 'error': {
          setError(raw.message)
          break
        }
        default:
          break
      }
    }

    ws.onopen = () => {
      setConnected(true)
      setError(null)
      const p = propsRef.current
      ws.send(
        JSON.stringify({
          type: 'hello',
          displayName: p.displayName,
          lat: p.lat,
          lon: p.lon,
        } satisfies ClientMessage),
      )
    }

    ws.onclose = () => {
      setConnected(false)
      peerIdRef.current = null
      closeAllHostPeers()
      closeListenerPc()
      stopLocalStream()
    }

    ws.onmessage = async (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as ServerMessage
        await handleMessage(msg)
      } catch {
        /* ignore */
      }
    }

    return () => {
      ws.close()
      wsRef.current = null
      peerIdRef.current = null
      closeAllHostPeers()
      closeListenerPc()
      stopLocalStream()
    }
  }, [connectToListener, ensureHostConnections, closeAllHostPeers, closeListenerPc, stopLocalStream, send])

  useEffect(() => {
    if (!connected || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return
    send({ type: 'location', lat, lon })
  }, [lat, lon, connected, send])

  const becomeHost = useCallback(() => {
    setError(null)
    send({ type: 'become-host' })
  }, [send])

  const resignHost = useCallback(() => {
    send({ type: 'resign-host' })
    closeAllHostPeers()
    stopLocalStream()
  }, [send, closeAllHostPeers, stopLocalStream])

  return {
    connected,
    peerId,
    hostPeerId,
    participants,
    error,
    listenStream,
    becomeHost,
    resignHost,
    clearError: () => setError(null),
  }
}
