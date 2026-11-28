import * as THREE from 'three'
import { PLATE, SCENE } from '../src/games/gaotai/config'
const ASPECT = 627/692
const pts: Array<[number,number,number]> = [
  [PLATE.x0, PLATE.y, SCENE.laneZ[0]-SCENE.laneWidth/2],
  [PLATE.x0, PLATE.y, SCENE.laneZ[1]+SCENE.laneWidth/2],
  [PLATE.x1, PLATE.y, SCENE.laneZ[0]-SCENE.laneWidth/2],
  [PLATE.x1, PLATE.y, SCENE.laneZ[1]+SCENE.laneWidth/2],
]
for (const d of [4,6,8,10,14,18]) {
  const dir = new THREE.Vector3(1,-0.35,-0.3).normalize()
  const target = new THREE.Vector3(3.2,0.9,1.1)
  const pos = target.clone().sub(dir.multiplyScalar(d))
  const cam = new THREE.PerspectiveCamera(40, ASPECT, 0.1, 260)
  cam.position.copy(pos); cam.lookAt(target); cam.updateMatrixWorld(); cam.updateProjectionMatrix()
  const pr = pts.map(([x,y,z]) => new THREE.Vector3(x,y,z).project(cam))
  console.log(`d=${d} pos=(${pos.toArray().map(v=>v.toFixed(1))}) ndc.x=${pr.map(v=>v.x.toFixed(2))} ndc.y=${pr.map(v=>v.y.toFixed(2))}`)
}
