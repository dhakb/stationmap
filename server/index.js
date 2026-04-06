import { WebSocketServer } from 'ws'
import { randomUUID } from 'node:crypto'

const PORT = Number(process.env.PORT) || 3847

/** @typedef {{ ws: import('ws').WebSocket, peerId: string, displayName: string, lat: number, lon: number, isHost: boolean }} Client */

/** @type {Map<string, Client>} */
const clients = new Map()

function broadcast(msg, exceptPeerId = null) {
  const data = JSON.stringify(msg)
  for (const c of clients.values()) {
    if (c.peerId === exceptPeerId) continue
    if (c.ws.readyState === 1) c.ws.send(data)
  }
}

function participantList() {
  return [...clients.values()].map((c) => ({
    peerId: c.peerId,
    displayName: c.displayName,
    lat: c.lat,
    lon: c.lon,
    isHost: c.isHost,
  }))
}

function currentHost() {
  for (const c of clients.values()) {
    if (c.isHost) return c.peerId
  }
  return null
}

function send(ws, msg) {
  if (ws.readyState === 1) ws.send(JSON.stringify(msg))
}

const wss = new WebSocketServer({ port: PORT })

wss.on('connection', (ws) => {
  let peerId = null

  ws.on('message', (raw) => {
    let msg
    try {
      msg = JSON.parse(String(raw))
    } catch {
      return
    }

    if (msg.type === 'hello') {
      peerId = randomUUID()
      const displayName =
        typeof msg.displayName === 'string' && msg.displayName.trim()
          ? msg.displayName.trim().slice(0, 64)
          : 'Anonymous'
      const lat = Number.isFinite(msg.lat) ? msg.lat : 40.7128
      const lon = Number.isFinite(msg.lon) ? msg.lon : -74.006
      const isHost = false

      clients.set(peerId, { ws, peerId, displayName, lat, lon, isHost })

      send(ws, {
        type: 'welcome',
        peerId,
        participants: participantList(),
        hostPeerId: currentHost(),
      })

      broadcast(
        {
          type: 'participant-joined',
          participant: {
            peerId,
            displayName,
            lat,
            lon,
            isHost,
          },
        },
        peerId,
      )
      return
    }

    if (!peerId || !clients.has(peerId)) return
    const self = clients.get(peerId)

    if (msg.type === 'become-host') {
      const existing = currentHost()
      if (existing && existing !== peerId) {
        send(ws, {
          type: 'error',
          code: 'HOST_TAKEN',
          message: 'Another participant is already hosting.',
        })
        return
      }
      for (const c of clients.values()) {
        c.isHost = c.peerId === peerId
      }
      broadcast({
        type: 'host-changed',
        hostPeerId: peerId,
        participants: participantList(),
      })
      return
    }

    if (msg.type === 'resign-host') {
      if (self.peerId !== currentHost()) return
      self.isHost = false
      broadcast({
        type: 'host-changed',
        hostPeerId: currentHost(),
        participants: participantList(),
      })
      return
    }

    if (msg.type === 'location') {
      if (!Number.isFinite(msg.lat) || !Number.isFinite(msg.lon)) return
      self.lat = msg.lat
      self.lon = msg.lon
      broadcast({
        type: 'participant-updated',
        participant: {
          peerId: self.peerId,
          displayName: self.displayName,
          lat: self.lat,
          lon: self.lon,
          isHost: self.isHost,
        },
      })
      return
    }

    if (msg.type === 'webrtc-offer' && msg.to && msg.sdp) {
      const target = clients.get(msg.to)
      if (target?.ws.readyState === 1) {
        send(target.ws, {
          type: 'webrtc-offer',
          from: peerId,
          sdp: msg.sdp,
        })
      }
      return
    }

    if (msg.type === 'webrtc-answer' && msg.to && msg.sdp) {
      const target = clients.get(msg.to)
      if (target?.ws.readyState === 1) {
        send(target.ws, {
          type: 'webrtc-answer',
          from: peerId,
          sdp: msg.sdp,
        })
      }
      return
    }

    if (msg.type === 'ice-candidate' && msg.to && msg.candidate != null) {
      const target = clients.get(msg.to)
      if (target?.ws.readyState === 1) {
        send(target.ws, {
          type: 'ice-candidate',
          from: peerId,
          candidate: msg.candidate,
        })
      }
    }
  })

  ws.on('close', () => {
    if (!peerId) return
    const wasHost = clients.get(peerId)?.isHost ?? false
    clients.delete(peerId)
    broadcast({ type: 'participant-left', peerId })
    if (wasHost) {
      for (const c of clients.values()) {
        c.isHost = false
      }
      broadcast({
        type: 'host-changed',
        hostPeerId: null,
        participants: participantList(),
      })
    }
  })
})

console.log(`StationMap signaling listening on ws://localhost:${PORT}`)
