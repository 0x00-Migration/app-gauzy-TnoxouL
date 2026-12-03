for (const name of ['MutationObserver', 'IntersectionObserver', 'ResizeObserver', 'FileReader']) {
  const proto = globalThis[name]?.prototype
  if (!proto) continue
  for (const key of Object.getOwnPropertyNames(proto)) {
    const desc = Object.getOwnPropertyDescriptor(proto, key)
    if (key !== 'constructor' && desc.configurable && !desc.enumerable) Object.defineProperty(proto, key, { ...desc, enumerable: true })
  }
}
