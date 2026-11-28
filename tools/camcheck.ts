/**
 * 取景检查（新尺度）：摆放机位要正视、两台都在画里；全景机位要框住整条赛道。
 * 用法：npx tsx tools/camcheck.ts
 */
import * as THREE from 'three'
import { CURVE, PLATE, SCENE, TRACK } from '../src/games/gaotai/config'

const W = 999
const H = 692
const Z = SCENE.laneZ
const playerPlate: Array<[number, number, number]> = [
  [PLATE.x0, PLATE.y, Z[1] - PLATE.width / 2],
  [PLATE.x0, PLATE.y, Z[1] + PLATE.width / 2],
  [PLATE.x1, PLATE.y, Z[1] - PLATE.width / 2],
  [PLATE.x1, PLATE.y, Z[1] + PLATE.width / 2],
]
const aiPlate: Array<[number, number, number]> = [
  [PLATE.x0, PLATE.y, Z[0] - PLATE.width / 2],
  [PLATE.x0, PLATE.y, Z[0] + PLATE.width / 2],
  [PLATE.x1, PLATE.y, Z[0] - PLATE.width / 2],
  [PLATE.x1, PLATE.y, Z[0] + PLATE.width / 2],
]
const trackPts: Array<[number, number, number]> = [
  [CURVE.x1, 0, Z[1]],
  [(CURVE.x1 + TRACK.end) / 2, 0.05, Z[1]],
  [TRACK.end, 0.05, Z[1]],
  [TRACK.end, 0.05, Z[0]],
]

function run(label: string, posArr: [number, number, number], tgtArr: [number, number, number], fov: number): void {
  const cam = new THREE.PerspectiveCamera(fov, W / H, 0.1, 300)
  cam.position.set(...posArr)
  cam.lookAt(new THREE.Vector3(...tgtArr))
  cam.updateMatrixWorld()
  cam.updateProjectionMatrix()
  const p = (xyz: [number, number, number]) => {
    const v = new THREE.Vector3(...xyz).project(cam)
    return [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H] as [number, number]
  }
  const box = (pts: Array<[number, number]>) => {
    const xs = pts.map((v) => v[0])
    const ys = pts.map((v) => v[1])
    return {
      w: Math.max(...xs) - Math.min(...xs),
      h: Math.max(...ys) - Math.min(...ys),
      ok: xs.every((x) => x > 2 && x < W - 2) && ys.every((y) => y > 2 && y < H - 2),
    }
  }
  const pr = [...playerPlate, ...aiPlate, ...trackPts].map(p)
  const pb = box(pr.slice(0, 4))
  const ab = box(pr.slice(4, 8))
  const fmt = (v: [number, number]) => `(${v[0].toFixed(0)},${v[1].toFixed(0)})`
  console.log(
    `${label} fov=${fov} 你的板=${((pb.w / W) * 100).toFixed(0)}%×${((pb.h / H) * 100).toFixed(0)}%${pb.ok ? '✓' : '✗'}` +
      ` AI板=${((ab.w / W) * 100).toFixed(0)}%×${((ab.h / H) * 100).toFixed(0)}%${ab.ok ? '✓' : '✗'}` +
      ` 弯道口${fmt(pr[8])} 直道末${fmt(pr[10])} 远道末${fmt(pr[11])}`,
  )
}

run('P1', [-5.6, 6.6, 0.5], [2.6, 0.7, 0.5], 42)
run('P2', [-6.2, 6.9, 0.5], [2.5, 0.7, 0.5], 40)
run('P3', [-5.2, 6.3, 0.4], [2.8, 0.75, 0.4], 44)
run('P4', [-6.0, 7.2, 0.4], [2.6, 0.6, 0.4], 40)

run('W1', [5.0, 11.0, 24.0], [5.0, 1.4, 0], 26)
run('W2', [5.0, 12.6, 28.0], [5.0, 1.5, 0], 26)
run('W3', [4.6, 11.6, 25.5], [4.6, 1.5, 0], 28)

run('P5', [-3.6, 7.0, 0.4], [1.2, 1.0, 0.4], 46)
run('P6', [-4.2, 6.8, 0.4], [1.6, 0.9, 0.4], 44)
run('P7', [-3.9, 7.4, 0.5], [1.4, 0.9, 0.5], 46)