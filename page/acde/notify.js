const TITLE = 'Gauzy'

export async function notify(body, tag, title = TITLE) {
  if (typeof Notification === 'undefined') return
  const allowed = Notification.permission === 'granted' || (await Notification.requestPermission()) === 'granted'
  if (allowed) new Notification(title, { body, tag })
}
