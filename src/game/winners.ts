import type { WinnerRecord } from './types'

const STORAGE_KEY = 'twelve-moderna-winners'
const MAX_WINNERS = 10

export function loadWinners(): WinnerRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as WinnerRecord[]
    if (!Array.isArray(parsed)) return []
    return parsed
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_WINNERS)
  } catch {
    return []
  }
}

function persist(list: WinnerRecord[]): WinnerRecord[] {
  const next = [...list]
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_WINNERS)
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  return next
}

export function saveWinner(name: string, score: number): WinnerRecord[] {
  const trimmed = name.trim() || 'Игрок'
  return persist([
    ...loadWinners(),
    {
      name: trimmed.slice(0, 40),
      score,
      date: new Date().toLocaleDateString('ru-RU'),
    },
  ])
}

export function deleteWinner(index: number): WinnerRecord[] {
  const list = loadWinners()
  if (index < 0 || index >= list.length) return list
  list.splice(index, 1)
  return persist(list)
}
