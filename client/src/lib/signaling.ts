export type Participant = {
  peerId: string
  displayName: string
  lat: number
  lon: number
  isHost: boolean
}

export type ServerMessage =
  | { type: 'welcome'; peerId: string; participants: Participant[]; hostPeerId: string | null }
  | { type: 'participant-joined'; participant: Participant }
  | { type: 'participant-left'; peerId: string }
  | { type: 'participant-updated'; participant: Participant }
  | { type: 'host-changed'; hostPeerId: string | null; participants: Participant[] }
  | { type: 'webrtc-offer'; from: string; sdp: string }
  | { type: 'webrtc-answer'; from: string; sdp: string }
  | { type: 'ice-candidate'; from: string; candidate: RTCIceCandidateInit | null }
  | { type: 'error'; code: string; message: string }

export type ClientMessage =
  | { type: 'hello'; displayName: string; lat: number; lon: number }
  | { type: 'become-host' }
  | { type: 'resign-host' }
  | { type: 'location'; lat: number; lon: number }
  | { type: 'webrtc-offer'; to: string; sdp: string }
  | { type: 'webrtc-answer'; to: string; sdp: string }
  | { type: 'ice-candidate'; to: string; candidate: RTCIceCandidateInit | null }
