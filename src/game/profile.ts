const NAME_KEY = 'twelve-moderna-player-name'

export function loadPlayerName(): string {
  try {
    return localStorage.getItem(NAME_KEY)?.trim() ?? ''
  } catch {
    return ''
  }
}

export function savePlayerName(name: string): string {
  const trimmed = name.trim().slice(0, 40)
  localStorage.setItem(NAME_KEY, trimmed)
  return trimmed
}
