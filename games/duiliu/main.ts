import '../../src/styles/theme.css'
import '../../src/games/duiliu/game.css'
import { DuiliuGame } from '../../src/games/duiliu/game'

const root = document.getElementById('app')
const canvas = document.getElementById('stage')
if (!root || !(canvas instanceof HTMLCanvasElement)) {
  throw new Error('游戏页面缺少 #app 或 #stage')
}

const game = new DuiliuGame(root, canvas)
const wanted = Number(new URLSearchParams(location.search).get('level'))
if (Number.isFinite(wanted) && wanted >= 1) game.enterLevel(wanted)
if (import.meta.hot) {
  import.meta.hot.dispose(() => game.destroy())
}
