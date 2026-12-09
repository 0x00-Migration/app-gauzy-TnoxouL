import { statusOf } from '../actions/time.js'
import { session } from '../gauzy.js'
import { notify } from '../notify.js'

const POLL_MS = 60_000
const HOUR_MS = 3_600_000
const LONG_HOURS = 4
const TIMER_NOTIFIED = 'dopame.longTimerNotified'

async function checkTimer() {
  const ctx = await session()
  const { running, lastLog } = await statusOf(ctx)
  if (!running || !lastLog?.startedAt) return
  const hours = Math.floor((Date.now() - new Date(lastLog.startedAt).getTime()) / HOUR_MS)
  if (hours < LONG_HOURS || localStorage.getItem(TIMER_NOTIFIED) === lastLog.startedAt) return
  localStorage.setItem(TIMER_NOTIFIED, lastLog.startedAt)
  await notify(`计时器已经走了 ${hours} 小时，忘了停的话点顶栏的计时器，或让总管停止`, 'timer')
}

export function startReminders() {
  setInterval(() => checkTimer().catch(() => {}), POLL_MS)
}
