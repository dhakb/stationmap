import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls, Stars } from '@react-three/drei'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { latLonToVector3 } from '../lib/geo'
import type { Participant } from '../lib/signaling'

const GLOBE_RADIUS = 2

function Earth() {
  const meshRef = useRef<THREE.Mesh>(null)
  useFrame((_s, dt) => {
    if (meshRef.current) meshRef.current.rotation.y += dt * 0.03
  })

  const { map, spec } = useMemo(() => {
    const loader = new THREE.TextureLoader()
    const earthMap = loader.load(
      'https://raw.githubusercontent.com/mrdoob/three.js/r152/examples/textures/planets/earth_atmos_2048.jpg',
    )
    earthMap.colorSpace = THREE.SRGBColorSpace
    const specular = loader.load(
      'https://raw.githubusercontent.com/mrdoob/three.js/r152/examples/textures/planets/earth_specular_2048.jpg',
    )
    return { map: earthMap, spec: specular }
  }, [])

  return (
    <mesh ref={meshRef}>
      <sphereGeometry args={[GLOBE_RADIUS, 64, 64]} />
      <meshPhongMaterial
        map={map}
        specularMap={spec}
        specular={new THREE.Color(0x333333)}
        shininess={8}
      />
    </mesh>
  )
}

function HostMarker({ position }: { position: THREE.Vector3 }) {
  const groupRef = useRef<THREE.Group>(null)
  useFrame((_s, t) => {
    if (groupRef.current) {
      const s = 1 + Math.sin(t * 3) * 0.08
      groupRef.current.scale.setScalar(s)
    }
  })

  return (
    <group ref={groupRef} position={position}>
      <mesh>
        <sphereGeometry args={[0.06, 16, 16]} />
        <meshBasicMaterial color="#ff6b35" toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.12, 0]}>
        <coneGeometry args={[0.04, 0.1, 8]} />
        <meshBasicMaterial color="#ffaa00" toneMapped={false} />
      </mesh>
      <sprite position={[0, 0.22, 0]} scale={[0.5, 0.125, 1]}>
        <spriteMaterial color="#1a1a24" opacity={0.85} transparent />
      </sprite>
      {/* Label as simple floating point — full text would need canvas texture; keep minimal */}
    </group>
  )
}

function ListenerDot({ position }: { position: THREE.Vector3 }) {
  return (
    <mesh position={position}>
      <sphereGeometry args={[0.035, 12, 12]} />
      <meshBasicMaterial color="#6eb5ff" toneMapped={false} />
    </mesh>
  )
}

function SceneContent({
  participants,
  localPeerId,
}: {
  participants: Participant[]
  localPeerId: string | null
}) {
  return (
    <>
      <color attach="background" args={['#070712']} />
      <ambientLight intensity={0.35} />
      <directionalLight position={[5, 3, 5]} intensity={1.2} />
      <Stars radius={80} depth={50} count={5000} factor={3} saturation={0} fade speed={0.5} />
      <Earth />
      {participants.map((p) => {
        if (p.peerId === localPeerId) return null
        const pos = latLonToVector3(p.lat, p.lon, GLOBE_RADIUS + 0.02)
        return p.isHost ? (
          <HostMarker key={p.peerId} position={pos} />
        ) : (
          <ListenerDot key={p.peerId} position={pos} />
        )
      })}
      <OrbitControls
        enablePan={false}
        minDistance={3.2}
        maxDistance={12}
        rotateSpeed={0.5}
        autoRotate
        autoRotateSpeed={0.15}
      />
    </>
  )
}

export function GlobeScene({
  participants,
  localPeerId,
}: {
  participants: Participant[]
  localPeerId: string | null
}) {
  return (
    <Canvas
      className="globe-canvas"
      camera={{ position: [0, 0.5, 5.5], fov: 50 }}
      gl={{ antialias: true, alpha: false }}
    >
      <SceneContent participants={participants} localPeerId={localPeerId} />
    </Canvas>
  )
}
