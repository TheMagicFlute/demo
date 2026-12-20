export type Theme = 'dark' | 'light'

export function setTheme(theme?: Theme) {
  const root = document.documentElement
  const currentBackground = theme ?? localStorage.getItem('theme')
  if (currentBackground === 'dark') {
    root.style.setProperty(
      '--color-background',
      getComputedStyle(root).getPropertyValue('--vt-c-black').trim(),
    )
    root.style.setProperty(
      '--color-background-soft',
      getComputedStyle(root).getPropertyValue('--vt-c-black-soft').trim(),
    )
    root.style.setProperty(
      '--color-background-mute',
      getComputedStyle(root).getPropertyValue('--vt-c-black-mute').trim(),
    )

    root.style.setProperty(
      '--color-border',
      getComputedStyle(root).getPropertyValue('--vt-c-divider-dark-2').trim(),
    )
    root.style.setProperty(
      '--color-border-hover',
      getComputedStyle(root).getPropertyValue('--vt-c-divider-dark-1').trim(),
    )

    root.style.setProperty(
      '--color-heading',
      getComputedStyle(root).getPropertyValue('--vt-c-text-dark-1').trim(),
    )
    root.style.setProperty(
      '--color-text',
      getComputedStyle(root).getPropertyValue('--vt-c-text-dark-2').trim(),
    )
  } else if (currentBackground === 'light') {
    root.style.setProperty(
      '--color-background',
      getComputedStyle(root).getPropertyValue('--vt-c-white').trim(),
    )
    root.style.setProperty(
      '--color-background-soft',
      getComputedStyle(root).getPropertyValue('--vt-c-white-soft').trim(),
    )
    root.style.setProperty(
      '--color-background-mute',
      getComputedStyle(root).getPropertyValue('--vt-c-white-mute').trim(),
    )

    root.style.setProperty(
      '--color-border',
      getComputedStyle(root).getPropertyValue('--vt-c-divider-light-2').trim(),
    )
    root.style.setProperty(
      '--color-border-hover',
      getComputedStyle(root).getPropertyValue('--vt-c-divider-light-1').trim(),
    )

    root.style.setProperty(
      '--color-heading',
      getComputedStyle(root).getPropertyValue('--vt-c-text-light-1').trim(),
    )
    root.style.setProperty(
      '--color-text',
      getComputedStyle(root).getPropertyValue('--vt-c-text-light-2').trim(),
    )
  }
}
