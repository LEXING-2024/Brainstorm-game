import '../../src/styles/theme.css'
import '../../src/games/gaotai/game.css'
import { GaotaiGame } from '../../src/games/gaotai/game'
import { initPhysics } from '../../src/games/gaotai/physics3d'

const root = document.getElementById('app')
const canvas = document.getElementById('stage')
if (!root || !(canvas instanceof HTMLCanvasElement)) {
  throw new Error('游戏页面缺少 #app 或 #stage')
}

void (async () => {
  // Rapier 的 WASM 要先解压初始化，之后才能建世界
  await initPhysics()
  const game = new GaotaiGame(root, canvas)
  if (import.meta.hot) {
    import.meta.hot.dispose(() => game.destroy())
  }
})()
