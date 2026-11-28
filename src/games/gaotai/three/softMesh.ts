/** 软体的 three 网格：顶点每帧从求解器抄进来，索引是固定的（上壳 + 下壳 + 侧壁）。 */
import * as THREE from 'three'
import { softTopology } from '../soft/mesh'
import type { ItemDef } from '../types'
import { itemSurfaceMaterial } from './item3d'
import { surfaceMaterial } from './textures'

/** 拖鞋的鞋带：一条跨过脚背的深色带子，顶点每帧吸附在最上层软壳上 */
function buildStrap(topo: ReturnType<typeof softTopology>): THREE.Mesh {
  const rows = 11
  const cols = 4
  const x0 = 0.05
  const halfW = 0.013
  const ySpan = 0.052
  const offsets = [-halfW, -halfW * 0.34, halfW * 0.34, halfW]
  const crown = [0, 0.005, 0.005, 0]
  const pos = new Float32Array(rows * cols * 3)
  const uv = new Float32Array(rows * cols * 2)
  const idx: number[] = []
  for (let r = 0; r < rows; r++) {
    const y = -ySpan + (2 * ySpan * r) / (rows - 1)
    for (let c = 0; c < cols; c++) {
      const x = x0 + offsets[c]
      const k = r * cols + c
      uv[k * 2] = x
      uv[k * 2 + 1] = y
    }
    if (r < rows - 1) {
      for (let c = 0; c < cols - 1; c++) {
        const a = r * cols + c
        const b = (r + 1) * cols + c
        idx.push(a, b, a + 1, b, b + 1, a + 1)
      }
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geo.setIndex(idx)
  const mat = surfaceMaterial('cloth', 0x2e3f73, { roughness: 0.72, metalness: 0.01, repeat: [2, 2], bump: 0.0032 })
  mat.side = THREE.DoubleSide
  const mesh = new THREE.Mesh(geo, mat)
  mesh.castShadow = true
  mesh.userData.strap = { topo, rows, cols, x0, offsets, crown, ySpan, arch: 0.026 }
  return mesh
}

function updateStrap(mesh: THREE.Mesh, positions: Float32Array): void {
  const s = mesh.userData.strap as
    | {
        topo: ReturnType<typeof softTopology>
        rows: number
        cols: number
        x0: number
        offsets: number[]
        crown: number[]
        ySpan: number
        arch: number
      }
    | undefined
  if (!s) return
  const { topo, rows, cols, x0, offsets, crown, ySpan, arch } = s
  const attr = mesh.geometry.getAttribute('position') as THREE.BufferAttribute
  const arr = attr.array as Float32Array
  const n = topo.n
  for (let r = 0; r < rows; r++) {
    const y = -ySpan + (2 * ySpan * r) / (rows - 1)
    const lift = arch * Math.cos((Math.PI / 2) * (y / ySpan)) + 0.002
    for (let c = 0; c < cols; c++) {
      const x = x0 + offsets[c]
      let best = 0
      let bestD = Infinity
      for (let i = 0; i < n; i++) {
        const dx = topo.rest[i * 3] - x
        const dy = topo.rest[i * 3 + 1] - y
        const d = dx * dx + dy * dy
        if (d < bestD) {
          bestD = d
          best = i
        }
      }
      const k = (r * cols + c) * 3
      arr[k] = x
      arr[k + 1] = y
      arr[k + 2] = positions[best * 3 + 2] + lift + crown[c]
    }
  }
  attr.needsUpdate = true
  mesh.geometry.computeVertexNormals()
}

/** 面包割口：五道深色细带，贴着上壳走，转起来也跟着弯 */
function buildBreadScores(topo: ReturnType<typeof softTopology>): THREE.Mesh {
  const lines = 4
  const rows = 9
  const pos = new Float32Array(lines * rows * 2 * 3)
  const idx: number[] = []
  for (let l = 0; l < lines; l++) {
    for (let r = 0; r < rows - 1; r++) {
      const base = (l * rows + r) * 2
      idx.push(base, base + 2, base + 1, base + 2, base + 3, base + 1)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setIndex(idx)
  const mat = new THREE.MeshStandardMaterial({ color: 0x8a4820, roughness: 0.88, metalness: 0.01 })
  mat.side = THREE.DoubleSide
  const mesh = new THREE.Mesh(geo, mat)
  mesh.userData.scores = { topo, lines, rows }
  return mesh
}

function updateBreadScores(mesh: THREE.Mesh, positions: Float32Array): void {
  const s = mesh.userData.scores as { topo: ReturnType<typeof softTopology>; lines: number; rows: number } | undefined
  if (!s) return
  const { topo, lines, rows } = s
  const attr = mesh.geometry.getAttribute('position') as THREE.BufferAttribute
  const arr = attr.array as Float32Array
  const n = topo.n
  for (let l = 0; l < lines; l++) {
    const cx = -0.06 + l * 0.04
    const ax = cx - 0.011
    const ay = -0.04
    const bx = cx + 0.013
    const by = 0.04
    const dx = bx - ax
    const dy = by - ay
    const len = Math.hypot(dx, dy) || 1
    const nx = -dy / len
    const ny = dx / len
    for (let r = 0; r < rows; r++) {
      const t = r / (rows - 1)
      const px = ax + dx * t
      const py = ay + dy * t
      for (let c = 0; c < 2; c++) {
        const off = c === 0 ? -0.0013 : 0.0013
        const x = px + nx * off
        const y = py + ny * off
        let best = 0
        let bestD = Infinity
        for (let i = 0; i < n; i++) {
          const ddx = topo.rest[i * 3] - x
          const ddy = topo.rest[i * 3 + 1] - y
          const d = ddx * ddx + ddy * ddy
          if (d < bestD) {
            bestD = d
            best = i
          }
        }
        const k = ((l * rows + r) * 2 + c) * 3
        arr[k] = x
        arr[k + 1] = y
        arr[k + 2] = positions[best * 3 + 2] + 0.0032
      }
    }
  }
  // 沿每条割口把高度抹两遍，去掉采样点造成的折角
  for (let l = 0; l < lines; l++) {
    for (let c = 0; c < 2; c++) {
      for (let pass = 0; pass < 2; pass++) {
        for (let r = 1; r < rows - 1; r++) {
          const z = ((l * rows + r) * 2 + c) * 3 + 2
          arr[z] = (arr[z - 6] + 2 * arr[z] + arr[z + 6]) / 4
        }
      }
    }
  }
  attr.needsUpdate = true
  mesh.geometry.computeVertexNormals()
}

export function buildSoftMesh(item: ItemDef): THREE.Mesh {
  const topo = softTopology(item)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(topo.n * 6), 3))
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(topo.n * 6), 3))
  // UV 直接用中面的世界坐标（单位米）：和挤出几何的贴图尺度一致，贴图不会被拉伸
  const uv = new Float32Array(topo.n * 4)
  for (let i = 0; i < topo.n; i++) {
    const x = topo.rest[i * 3]
    const y = topo.rest[i * 3 + 1]
    uv[i * 2] = x
    uv[i * 2 + 1] = y
    uv[(topo.n + i) * 2] = x
    uv[(topo.n + i) * 2 + 1] = y
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geo.setIndex(new THREE.BufferAttribute(new Uint32Array(topo.renderIndex), 1))
  const mat = itemSurfaceMaterial(item.id)
  mat.side = THREE.DoubleSide
  const mesh = new THREE.Mesh(geo, mat)
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.frustumCulled = false
  mesh.userData.shell = { n: topo.n, edges: topo.edges }
  if (item.id === 'slipper') mesh.add(buildStrap(topo))
  if (item.id === 'bread') mesh.add(buildBreadScores(topo))
  return mesh
}

/**
 * 软面片是「耳切三角化 + 细分」出来的，法线在舌形三角上会聚成一圈圈折痕。
 * 沿边把上下两壳的法线各做两遍邻域平均，曲面就顺了（形状不动，只是光影连续）。
 */
function smoothShellNormals(mesh: THREE.Mesh): void {
  const shell = mesh.userData.shell as { n: number; edges: Uint32Array } | undefined
  if (!shell) return
  const geo = mesh.geometry
  const attr = geo.getAttribute('normal') as THREE.BufferAttribute | undefined
  if (!attr) return
  const arr = attr.array as Float32Array
  const { n, edges } = shell
  let tmp = mesh.userData.normalTmp as Float32Array | undefined
  if (!tmp || tmp.length !== arr.length) {
    tmp = new Float32Array(arr.length)
    mesh.userData.normalTmp = tmp
  }
  const weight = 1.15
  for (let pass = 0; pass < 2; pass++) {
    tmp.fill(0)
    for (let base = 0; base < 2; base++) {
      const off = base * n
      for (let k = 0; k < edges.length; k += 2) {
        const a = (off + edges[k]) * 3
        const b = (off + edges[k + 1]) * 3
        for (let c = 0; c < 3; c++) {
          tmp[a + c] += arr[b + c]
          tmp[b + c] += arr[a + c]
        }
      }
      for (let i = 0; i < n; i++) {
        const o = (off + i) * 3
        let x = arr[o] * weight + tmp[o]
        let y = arr[o + 1] * weight + tmp[o + 1]
        let z = arr[o + 2] * weight + tmp[o + 2]
        const len = Math.hypot(x, y, z) || 1
        arr[o] = x / len
        arr[o + 1] = y / len
        arr[o + 2] = z / len
      }
    }
  }
  attr.needsUpdate = true
}

/** 把求解出来的顶点写进几何（相对赛道中线的世界坐标） */
export function updateSoftMesh(mesh: THREE.Mesh, positions: Float32Array): void {
  const geo = mesh.geometry
  const attr = geo.getAttribute('position') as THREE.BufferAttribute
  const arr = attr.array as Float32Array
  arr.set(positions)
  attr.needsUpdate = true
  geo.computeVertexNormals()
  smoothShellNormals(mesh)
  for (const child of mesh.children) {
    if (child.userData.strap) updateStrap(child as THREE.Mesh, positions)
    if (child.userData.scores) updateBreadScores(child as THREE.Mesh, positions)
  }
}

/**
 * 静止姿态的软体网格：摆放预览 / 商店卡片用。
 * 和飞行中的软体同一个几何，所以预览和松手后看到的是同一个形状。
 */
export function buildSoftPreview(item: ItemDef): THREE.Mesh {
  const topo = softTopology(item)
  const mesh = buildSoftMesh(item)
  const arr = new Float32Array(topo.n * 6)
  for (let i = 0; i < topo.n; i++) {
    const x = topo.rest[i * 3]
    const y = topo.rest[i * 3 + 1]
    const t = topo.thick[i]
    arr[i * 3] = x
    arr[i * 3 + 1] = y
    arr[i * 3 + 2] = t
    const j = (i + topo.n) * 3
    arr[j] = x
    arr[j + 1] = y
    arr[j + 2] = -t
  }
  updateSoftMesh(mesh, arr)
  return mesh
}
