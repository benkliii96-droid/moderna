import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

type DiceProps = {
  value: number | null
  rolling: boolean
  spinKey: number
  onSettled?: (value: number) => void
}

const SIZE = 1
const HALF = SIZE / 2
const RADIUS = 0.14

const FACE_DIRS: Array<{ face: number; dir: THREE.Vector3 }> = [
  { face: 3, dir: new THREE.Vector3(1, 0, 0) },
  { face: 4, dir: new THREE.Vector3(-1, 0, 0) },
  { face: 2, dir: new THREE.Vector3(0, 1, 0) },
  { face: 5, dir: new THREE.Vector3(0, -1, 0) },
  { face: 1, dir: new THREE.Vector3(0, 0, 1) },
  { face: 6, dir: new THREE.Vector3(0, 0, -1) },
]

const PIP_UV: Record<number, Array<[number, number]>> = {
  1: [[0.5, 0.5]],
  2: [
    [0.28, 0.28],
    [0.72, 0.72],
  ],
  3: [
    [0.28, 0.28],
    [0.5, 0.5],
    [0.72, 0.72],
  ],
  4: [
    [0.28, 0.28],
    [0.72, 0.28],
    [0.28, 0.72],
    [0.72, 0.72],
  ],
  5: [
    [0.28, 0.28],
    [0.72, 0.28],
    [0.5, 0.5],
    [0.28, 0.72],
    [0.72, 0.72],
  ],
  6: [
    [0.28, 0.25],
    [0.72, 0.25],
    [0.28, 0.5],
    [0.72, 0.5],
    [0.28, 0.75],
    [0.72, 0.75],
  ],
}

function makeConcavePipTexture(n: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, 256, 256)

  for (const [ux, uy] of PIP_UV[n]) {
    const px = ux * 256
    const py = uy * 256
    const r = 22

    const shade = ctx.createRadialGradient(px - 3, py - 4, 2, px, py, r)
    shade.addColorStop(0, 'rgba(20,16,12,0.95)')
    shade.addColorStop(0.45, 'rgba(45,38,32,0.88)')
    shade.addColorStop(0.78, 'rgba(70,60,50,0.55)')
    shade.addColorStop(1, 'rgba(90,80,70,0)')
    ctx.fillStyle = shade
    ctx.beginPath()
    ctx.arc(px, py, r, 0, Math.PI * 2)
    ctx.fill()

    ctx.strokeStyle = 'rgba(255,255,255,0.28)'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.arc(px - 1.5, py - 2, r * 0.72, -Math.PI * 0.9, Math.PI * 0.15)
    ctx.stroke()

    ctx.strokeStyle = 'rgba(0,0,0,0.35)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(px + 1, py + 2, r * 0.78, Math.PI * 0.15, Math.PI * 1.05)
    ctx.stroke()
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

function readFaceUp(quat: THREE.Quaternion): { face: number; alignment: number } {
  const up = new THREE.Vector3(0, 1, 0)
  const tmp = new THREE.Vector3()
  let best = 1
  let bestDot = -Infinity
  for (const { face, dir } of FACE_DIRS) {
    tmp.copy(dir).applyQuaternion(quat)
    const d = tmp.dot(up)
    if (d > bestDot) {
      bestDot = d
      best = face
    }
  }
  return { face: best, alignment: bestDot }
}

function quatBringFaceUp(current: THREE.Quaternion, face: number): THREE.Quaternion {
  const local = FACE_DIRS.find((f) => f.face === face)!.dir.clone()
  const world = local.applyQuaternion(current)
  const align = new THREE.Quaternion().setFromUnitVectors(
    world.clone().normalize(),
    new THREE.Vector3(0, 1, 0),
  )
  return align.multiply(current.clone()).normalize()
}

function createDieMesh(): THREE.Group {
  const group = new THREE.Group()

  const body = new THREE.Mesh(
    new RoundedBoxGeometry(SIZE, SIZE, SIZE, 7, RADIUS),
    new THREE.MeshPhysicalMaterial({
      color: 0xfffaf3,
      roughness: 0.28,
      metalness: 0.06,
      clearcoat: 0.45,
      clearcoatRoughness: 0.35,
    }),
  )
  body.castShadow = true
  body.receiveShadow = true
  group.add(body)

  const faceSize = SIZE - RADIUS * 1.2
  const offset = HALF + 0.012
  const facePlacements: Array<{
    face: number
    position: [number, number, number]
    rotation: [number, number, number]
  }> = [
    { face: 1, position: [0, 0, offset], rotation: [0, 0, 0] },
    { face: 6, position: [0, 0, -offset], rotation: [0, Math.PI, 0] },
    { face: 2, position: [0, offset, 0], rotation: [-Math.PI / 2, 0, 0] },
    { face: 5, position: [0, -offset, 0], rotation: [Math.PI / 2, 0, 0] },
    { face: 3, position: [offset, 0, 0], rotation: [0, Math.PI / 2, 0] },
    { face: 4, position: [-offset, 0, 0], rotation: [0, -Math.PI / 2, 0] },
  ]

  for (const { face, position, rotation } of facePlacements) {
    const mat = new THREE.MeshBasicMaterial({
      map: makeConcavePipTexture(face),
      transparent: true,
      depthWrite: false,
    })
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(faceSize, faceSize), mat)
    plate.position.set(...position)
    plate.rotation.set(...rotation)
    plate.renderOrder = 2
    group.add(plate)
  }

  return group
}

export default function Dice({ value, rolling, spinKey, onSettled }: DiceProps) {
  const mountRef = useRef<HTMLDivElement>(null)
  const onSettledRef = useRef(onSettled)
  onSettledRef.current = onSettled

  const apiRef = useRef<{ startRoll: () => void } | null>(null)

  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return

    const width = mount.clientWidth || 280
    const height = mount.clientHeight || 280

    const scene = new THREE.Scene()
    scene.background = null

    const TABLE_R = 3.95
    const PLAY_R = 3.5
    const VIEW = TABLE_R * 1.0
    const WALL_REST = 0.62
    const aspect = width / height
    const camera = new THREE.OrthographicCamera(
      -VIEW * aspect,
      VIEW * aspect,
      VIEW,
      -VIEW,
      0.1,
      100,
    )
    camera.position.set(0, 20, 0.01)
    camera.lookAt(0, 0, 0)

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(width, height)
    renderer.setClearColor(0x000000, 0)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.12
    mount.appendChild(renderer.domElement)

    const hemi = new THREE.HemisphereLight(0xfff6ea, 0xb8c4b4, 0.55)
    scene.add(hemi)
    const ambient = new THREE.AmbientLight(0xffffff, 0.35)
    scene.add(ambient)

    const key = new THREE.DirectionalLight(0xfff5e8, 1.35)
    key.position.set(3.5, 12, 2.2)
    key.castShadow = true
    key.shadow.mapSize.set(2048, 2048)
    key.shadow.radius = 3.5
    key.shadow.bias = -0.00015
    key.shadow.camera.near = 1
    key.shadow.camera.far = 28
    key.shadow.camera.left = -7
    key.shadow.camera.right = 7
    key.shadow.camera.top = 7
    key.shadow.camera.bottom = -7
    scene.add(key)
    const fill = new THREE.DirectionalLight(0xd9e6ff, 0.55)
    fill.position.set(-5, 7, -3.5)
    scene.add(fill)
    const rimLight = new THREE.DirectionalLight(0xffffff, 0.25)
    rimLight.position.set(0, 4, 6)
    scene.add(rimLight)

    const tableMat = new THREE.MeshStandardMaterial({
      color: 0xcfd9c8,
      roughness: 0.82,
      metalness: 0.03,
    })
    const table = new THREE.Mesh(
      new THREE.CylinderGeometry(TABLE_R, TABLE_R * 0.98, 0.26, 96),
      tableMat,
    )
    table.position.y = -0.13
    table.receiveShadow = true
    table.castShadow = true
    scene.add(table)

    const feltCanvas = document.createElement('canvas')
    feltCanvas.width = 512
    feltCanvas.height = 512
    const fctx = feltCanvas.getContext('2d')!
    const fg = fctx.createRadialGradient(256, 256, 40, 256, 256, 260)
    fg.addColorStop(0, '#eef5e8')
    fg.addColorStop(0.55, '#dce7d4')
    fg.addColorStop(1, '#c5d2bb')
    fctx.fillStyle = fg
    fctx.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 1200; i++) {
      fctx.fillStyle = `rgba(90,110,80,${Math.random() * 0.035})`
      fctx.fillRect(Math.random() * 512, Math.random() * 512, 1.5, 1.5)
    }
    const feltTex = new THREE.CanvasTexture(feltCanvas)
    feltTex.colorSpace = THREE.SRGBColorSpace
    feltTex.anisotropy = 8

    const topMat = new THREE.MeshStandardMaterial({
      map: feltTex,
      roughness: 0.88,
      metalness: 0.02,
    })
    const top = new THREE.Mesh(new THREE.CircleGeometry(TABLE_R - 0.1, 96), topMat)
    top.rotation.x = -Math.PI / 2
    top.position.y = 0.002
    top.receiveShadow = true
    scene.add(top)

    const rimMat = new THREE.MeshPhysicalMaterial({
      color: 0x8f9a84,
      roughness: 0.35,
      metalness: 0.22,
      clearcoat: 0.3,
      clearcoatRoughness: 0.4,
    })
    const rim = new THREE.Mesh(new THREE.TorusGeometry(PLAY_R + 0.1, 0.15, 18, 96), rimMat)
    rim.rotation.x = Math.PI / 2
    rim.position.y = 0.14
    rim.castShadow = true
    rim.receiveShadow = true
    scene.add(rim)

    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xa8b49c,
      roughness: 0.55,
      metalness: 0.08,
      side: THREE.DoubleSide,
    })
    const wall = new THREE.Mesh(
      new THREE.CylinderGeometry(PLAY_R + 0.22, PLAY_R + 0.22, 0.38, 96, 1, true),
      wallMat,
    )
    wall.position.y = 0.18
    wall.receiveShadow = true
    scene.add(wall)

    const die = createDieMesh()
    die.position.set(0, HALF, 0)
    scene.add(die)

    let raf = 0
    let last = performance.now()
    let mode: 'idle' | 'physics' = 'idle'
    let settleNotified = true
    let rollStartedAt = 0
    let flatFrames = 0
    let edgeFrames = 0

    const velocity = new THREE.Vector3()
    const angular = new THREE.Vector3()
    const tipTarget = new THREE.Quaternion()
    const FACE_FLAT = 0.9

    const GRAVITY = -46
    const REST = 0.42
    const FRICTION = 0.7
    const LIMIT = PLAY_R - HALF * 0.92

    function startRoll() {
      settleNotified = false
      mode = 'physics'
      flatFrames = 0
      edgeFrames = 0
      rollStartedAt = performance.now()
      die.position.set(
        (Math.random() - 0.5) * 1.4,
        5.8 + Math.random() * 0.8,
        (Math.random() - 0.5) * 1.4,
      )
      die.quaternion.setFromEuler(
        new THREE.Euler(
          Math.random() * Math.PI * 2,
          Math.random() * Math.PI * 2,
          Math.random() * Math.PI * 2,
        ),
      )
      velocity.set((Math.random() - 0.5) * 3.6, -1.4, (Math.random() - 0.5) * 3.6)
      angular.set(
        (Math.random() - 0.5) * 18,
        (Math.random() - 0.5) * 18,
        (Math.random() - 0.5) * 18,
      )
    }

    apiRef.current = { startRoll }

    function finishRoll() {
      mode = 'idle'
      velocity.set(0, 0, 0)
      angular.set(0, 0, 0)
      die.position.y = HALF
      if (!settleNotified) {
        settleNotified = true
        const { face } = readFaceUp(die.quaternion)
        onSettledRef.current?.(face)
      }
    }

    function settleFromEdge(dt: number) {
      const { face } = readFaceUp(die.quaternion)
      tipTarget.copy(quatBringFaceUp(die.quaternion, face))
      // Минимальный доворот (~до 45°), без кувырков и зависаний.
      const t = 1 - Math.exp(-7 * dt)
      die.quaternion.slerp(tipTarget, t)
      die.quaternion.normalize()
      angular.set(0, 0, 0)
      velocity.x *= 0.88
      velocity.z *= 0.88
      velocity.y = Math.min(velocity.y, 0)
      die.position.y = THREE.MathUtils.lerp(die.position.y, HALF, 1 - Math.exp(-7 * dt))
    }

    function collideWall() {
      const dist = Math.hypot(die.position.x, die.position.z)
      if (dist <= LIMIT || dist < 1e-6) return

      const nx = die.position.x / dist
      const nz = die.position.z / dist
      die.position.x = nx * LIMIT
      die.position.z = nz * LIMIT

      const vn = velocity.x * nx + velocity.z * nz
      if (vn > 0) {
        velocity.x -= (1 + WALL_REST) * vn * nx
        velocity.z -= (1 + WALL_REST) * vn * nz
        angular.y += (Math.random() - 0.5) * 4
        angular.x += nz * vn * 0.35
        angular.z -= nx * vn * 0.35
        if (die.position.y <= HALF + 0.05) {
          velocity.y += Math.min(2.4, Math.abs(vn) * 0.35)
        }
      }
    }

    function tick(now: number) {
      const dt = Math.min(0.032, (now - last) / 1000)
      last = now

      if (mode === 'physics') {
        velocity.y += GRAVITY * dt
        die.position.x += velocity.x * dt
        die.position.y += velocity.y * dt
        die.position.z += velocity.z * dt

        const qDelta = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(angular.x * dt, angular.y * dt, angular.z * dt),
        )
        die.quaternion.multiply(qDelta)
        die.quaternion.normalize()

        const { alignment } = readFaceUp(die.quaternion)
        const contactY = HALF / Math.max(alignment, 0.58)

        if (die.position.y <= contactY) {
          die.position.y = contactY
          if (velocity.y < 0) {
            velocity.y = -velocity.y * REST
            velocity.x *= FRICTION
            velocity.z *= FRICTION
            angular.multiplyScalar(0.62)
            if (Math.abs(velocity.y) < 0.9) velocity.y = 0
          }
        }

        collideWall()

        const onTable = die.position.y <= contactY + 0.02
        const speed = velocity.length() + angular.length() * 0.12
        const flatOnFace = alignment >= FACE_FLAT
        const onEdge = onTable && !flatOnFace
        const slowing = speed < 2.4

        if (onEdge && slowing) {
          edgeFrames += 1
          flatFrames = 0
          if (edgeFrames > 8) {
            settleFromEdge(dt)
          }
        } else if (onTable && flatOnFace && speed < 1.2) {
          edgeFrames = 0
          flatFrames += 1
          angular.multiplyScalar(0.75)
        } else {
          if (!onEdge) edgeFrames = 0
          flatFrames = 0
        }

        const timedOut = performance.now() - rollStartedAt > 4000
        if (flatFrames > 6 || (timedOut && flatOnFace)) {
          finishRoll()
        } else if (timedOut && !flatOnFace) {
          settleFromEdge(dt)
        }
      }

      renderer.render(scene, camera)
      raf = requestAnimationFrame(tick)
    }

    raf = requestAnimationFrame(tick)

    const onResize = () => {
      const w = mount.clientWidth || 280
      const h = mount.clientHeight || 280
      const a = w / h
      camera.left = -VIEW * a
      camera.right = VIEW * a
      camera.top = VIEW
      camera.bottom = -VIEW
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    }
    window.addEventListener('resize', onResize)

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', onResize)
      apiRef.current = null
      die.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose()
          const mat = obj.material
          if (Array.isArray(mat)) {
            mat.forEach((m) => {
              if (m.map) m.map.dispose()
              m.dispose()
            })
          } else {
            if (mat.map) mat.map.dispose()
            mat.dispose()
          }
        }
      })
      table.geometry.dispose()
      tableMat.dispose()
      top.geometry.dispose()
      topMat.dispose()
      feltTex.dispose()
      rim.geometry.dispose()
      rimMat.dispose()
      wall.geometry.dispose()
      wallMat.dispose()
      renderer.dispose()
      mount.removeChild(renderer.domElement)
    }
  }, [])

  useEffect(() => {
    if (!apiRef.current || !rolling) return
    apiRef.current.startRoll()
  }, [spinKey, rolling])

  return (
    <div className="die-stage">
      <div className="die-canvas" ref={mountRef} />
      {!rolling && value ? (
        <p className="die-result" key={`r-${spinKey}-${value}`}>
          Выпало: <strong>{value}</strong>
        </p>
      ) : (
        <p className="die-result die-result--placeholder"> </p>
      )}
    </div>
  )
}
