import '../../src/styles/theme.css'
import '../../src/games/wuyanqu/game.css'
import { WuyanquGame } from '../../src/games/wuyanqu/game'

const root = document.getElementById('app')
const canvas = document.getElementById('stage')
if (!root || !(canvas instanceof HTMLCanvasElement)) {
  throw new Error('游戏页面缺少 #app 或 #stage')
}

const game = new WuyanquGame(root, canvas)
if (import.meta.hot) {
  import.meta.hot.dispose(() => game.destroy())
}
