const PIP_MAP: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
}

type DiceProps = {
  value: number | null
  spinning?: boolean
  size?: 'lg' | 'sm'
}

export function Dice({ value, spinning = false, size = 'lg' }: DiceProps) {
  const face = value && value >= 1 && value <= 6 ? value : 1
  const pips = PIP_MAP[face]

  return (
    <div
      className={`die die-${size}${spinning ? ' die-spin' : ''}${value ? ' die-land' : ''}`}
      aria-label={spinning ? 'Кубик крутится' : value ? `Выпало ${value}` : 'Кубик'}
    >
      <div className="die-face">
        {Array.from({ length: 9 }, (_, i) => (
          <span
            key={i}
            className={`pip${pips.includes(i) && !spinning ? ' pip-on' : ''}`}
          />
        ))}
      </div>
    </div>
  )
}
