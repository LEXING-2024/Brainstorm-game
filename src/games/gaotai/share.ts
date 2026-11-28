/** 战绩分享 / 复制：把一段文字交给系统分享面板，失败就退回剪贴板。 */
export function shareText(text: string, onDone: () => void, onFail: () => void): void {
  const nav = navigator as Navigator & { share?: (data: { text: string }) => Promise<void> }
  if (nav.share) {
    void nav.share({ text }).catch(() => copyText(text, onDone, onFail))
    return
  }
  copyText(text, onDone, onFail)
}

export function copyText(text: string, onDone: () => void, onFail: () => void): void {
  if (navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(text).then(onDone, () => fallbackCopy(text, onDone, onFail))
    return
  }
  fallbackCopy(text, onDone, onFail)
}

function fallbackCopy(text: string, onDone: () => void, onFail: () => void): void {
  const ta = document.createElement('textarea')
  ta.value = text
  ta.style.position = 'fixed'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  ta.select()
  try {
    document.execCommand('copy')
    onDone()
  } catch {
    onFail()
  }
  ta.remove()
}
