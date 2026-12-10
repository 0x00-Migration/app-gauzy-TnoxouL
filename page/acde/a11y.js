import { fieldLabel, startNaming } from './a11y/engine.js'

const zh = navigator.language.toLowerCase().startsWith('zh')
const say = (chinese, english) => (zh ? chinese : english)

const ICONS = {
  'trash-2-outline': say('删除', 'Delete'),
  'edit-outline': say('编辑', 'Edit'),
  'plus-outline': say('添加', 'Add'),
  'grid-outline': say('网格视图', 'Grid view'),
  'list-outline': say('列表视图', 'List view'),
  'close-outline': say('关闭', 'Close'),
  'arrow-back-outline': say('返回', 'Back'),
  'arrow-left': say('返回', 'Back'),
  'arrow-ios-back-outline': say('上一个', 'Previous'),
  'arrow-ios-forward-outline': say('下一个', 'Next'),
}

const TIMER_ICONS = {
  play: say('开始计时', 'Start timer'),
  pause: say('停止计时', 'Stop timer'),
  stop: say('停止计时', 'Stop timer'),
  stopwatch: say('计时模式', 'Timer mode'),
  'menu-outline': say('手动补记模式', 'Manual time mode'),
  'expand-outline': say('展开计时器', 'Expand timer'),
  'minus-outline': say('收起计时器', 'Collapse timer'),
  'close-outline': say('关闭计时器', 'Close timer'),
}

const DATE_ICONS = {
  'arrow-ios-back-outline': say('上一段时间', 'Previous period'),
  'arrow-ios-forward-outline': say('下一段时间', 'Next period'),
}

const HEADER_LINKS = [say('有什么新的', "What's new"), say('快捷设置', 'Quick settings')]
const SOCIAL = { github: 'GitHub', gitlab: 'GitLab', facebook: 'Facebook', linkedin: 'LinkedIn' }
const SIGN_IN = { ...SOCIAL, google: 'Google', twitter: 'X', microsoft: 'Microsoft' }

const iconOf = (el) =>
  el.querySelector('nb-icon')?.getAttribute('icon') ??
  el.querySelector('svg[data-icon]')?.getAttribute('data-icon') ??
  (el.querySelector('i')?.getAttribute('class') ?? '').split(/\s+/).find((name) => name.startsWith('fa-'))?.slice(3) ??
  null

const valueOf = (el) => el.textContent.replace(/\s+/g, ' ').trim()
const shown = (el) => el.getBoundingClientRect().width > 0
const CLEAR_MARK = /^×\s*|\s*×$/g
const selectedText = (value) => valueOf(value.querySelector('.ng-value-label') ?? value).replace(CLEAR_MARK, '')
const selectedOf = (el) => ({
  'aria-valuetext': [...el.closest('ng-select').querySelectorAll('.ng-value')].map(selectedText).join('、'),
})

const headerLink = (el) => {
  const links = [...document.querySelectorAll('ngx-header .toggle-layout a.icon-container')].filter(shown)
  return HEADER_LINKS[links.indexOf(el)] ?? null
}

const selectName = (el) => {
  const label = fieldLabel(el.closest('nb-select'))
  const value = valueOf(el)
  if (label && value && label !== value) return `${label}: ${value}`
  return label ?? (value || null)
}

const signIn = (el) => {
  const provider = SIGN_IN[new URL(el.href).pathname.split('/').pop()]
  return provider ? say(`用 ${provider} 登录`, `Sign in with ${provider}`) : null
}

const rules = [
  { selector: 'gauzy-switch-theme input[role="switch"]', name: () => say('深色主题', 'Dark theme') },
  { selector: 'a.social-link[href*="/api/auth/"]', name: signIn },
  { selector: '.ng-arrow-wrapper, nb-toggle .toggle', hide: true },
  { selector: 'ngx-web-time-tracker button', force: true, name: (el) => TIMER_ICONS[iconOf(el)] ?? null },
  { selector: 'ngx-header .toggle-layout a.icon-container', name: headerLink },
  { selector: '.contact-photo .image', role: 'button', name: () => say('上传图片', 'Upload image') },
  { selector: 'ngx-date-range-picker button', name: (el) => DATE_ICONS[iconOf(el)] ?? null },
  { selector: 'ngx-date-range-picker input', name: () => say('日期范围', 'Date range') },
  {
    selector: 'ng-select:not(.employee):not([class*="organization"]) input',
    force: true,
    state: selectedOf,
    name: (el) => fieldLabel(el.closest('ng-select')),
  },
  { selector: 'ng-select.employee input', force: true, state: selectedOf, name: () => say('选择员工', 'Select employee') },
  {
    selector: 'ng-select[class*="organization"] input',
    force: true,
    state: selectedOf,
    name: () => say('选择组织', 'Select organization'),
  },
  { selector: 'nb-select > button', force: true, name: selectName },
  { selector: 'nb-option', role: 'option', force: true, name: valueOf },
  { selector: 'button, a', name: (el) => ICONS[iconOf(el)] ?? null },
  ...Object.entries(SOCIAL).map(([key, name]) => ({ selector: `a.ion-logo-${key}`, name: () => name })),
]

startNaming({ rules, dialogs: 'nb-dialog-container, nb-window' })

document.addEventListener(
  'input',
  (event) => {
    if (!event.target.closest?.('angular2-smart-table')) return
    event.target.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }))
  },
  true,
)
