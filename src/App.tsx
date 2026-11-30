import { useEffect, useRef, useState } from 'react'
import Dice from './Dice'
import {
  applyTurnScore,
  computerShouldContinue,
  createInitialState,
  decideWinner,
  describeTurnResult,
  emptyTurn,
  sumRolls,
} from './game/logic'
import { loadPlayerName, savePlayerName } from './game/profile'
import type { GameState, WinnerRecord } from './game/types'
import { deleteWinner, loadWinners, saveWinner } from './game/winners'
import './App.css'

function formatRolls(rolls: number[]): string {
  return rolls.length ? rolls.join(' + ') : '—'
}

export default function App() {
  const [game, setGame] = useState<GameState>(createInitialState)
  const [winners, setWinners] = useState<WinnerRecord[]>([])
  const [playerName, setPlayerName] = useState('')
  const [nameDraft, setNameDraft] = useState('')
  const [showNameModal, setShowNameModal] = useState(false)
  const [nameModalMode, setNameModalMode] = useState<'enter' | 'edit'>('enter')
  const [resultSaved, setResultSaved] = useState(false)
  const [saveSkipped, setSaveSkipped] = useState(false)
  const [confirmNewGame, setConfirmNewGame] = useState(false)

  const [rolling, setRolling] = useState(false)
  const [diceValue, setDiceValue] = useState<number | null>(null)
  const [spinKey, setSpinKey] = useState(0)

  const rollLock = useRef(false)
  const pendingDone = useRef<((value: number) => void) | null>(null)
  const pendingValue = useRef(0)
  const timers = useRef<number[]>([])

  useEffect(() => {
    setWinners(loadWinners())
    const name = loadPlayerName()
    if (name) {
      setPlayerName(name)
    } else {
      setNameModalMode('enter')
      setNameDraft('')
      setShowNameModal(true)
    }
    return () => {
      timers.current.forEach((id) => window.clearTimeout(id))
    }
  }, [])

  function clearTimers() {
    timers.current.forEach((id) => window.clearTimeout(id))
    timers.current = []
  }

  function later(fn: () => void, ms: number) {
    const id = window.setTimeout(fn, ms)
    timers.current.push(id)
  }

  function openEditName() {
    setNameModalMode('edit')
    setNameDraft(playerName)
    setShowNameModal(true)
  }

  function handleNameSubmit(e: React.FormEvent) {
    e.preventDefault()
    const saved = savePlayerName(nameDraft)
    if (!saved) return
    setPlayerName(saved)
    setShowNameModal(false)
  }

  function doStartNewGame() {
    clearTimers()
    rollLock.current = false
    pendingDone.current = null
    setRolling(false)
    setDiceValue(null)
    setGame(createInitialState())
    setResultSaved(false)
    setSaveSkipped(false)
    setConfirmNewGame(false)
  }

  function finishPlayerTurn(prev: GameState, rolls: number[]): GameState {
    const before = prev.playerScore
    const score = applyTurnScore(before, rolls)
    const result = describeTurnResult(before, rolls)
    return {
      ...prev,
      phase: 'computer',
      playerScore: score,
      playerTurn: { rolls, done: true },
      computerTurn: emptyTurn(),
      status: `Ваш ход: ${result}. Ход компьютера…`,
    }
  }

  function animateRoll(onDone: (value: number) => void) {
    if (rollLock.current) return
    rollLock.current = true
    pendingDone.current = onDone
    setSpinKey((k) => k + 1)
    setRolling(true)
  }

  function handleDieSettled(value: number) {
    pendingValue.current = value
    setDiceValue(value)
    setRolling(false)
    later(() => {
      const done = pendingDone.current
      pendingDone.current = null
      rollLock.current = false
      done?.(value)
    }, 180)
  }

  function playerRoll() {
    if (!playerName) return
    if (game.phase !== 'player' || game.playerTurn.done || rolling) return
    if (game.playerTurn.rolls.length >= 3) return

    setGame((prev) => ({ ...prev, status: 'Бросок…' }))

    animateRoll((value) => {
      setGame((prev) => {
        if (prev.phase !== 'player' || prev.playerTurn.done) return prev
        const rolls = [...prev.playerTurn.rolls, value]
        if (rolls.length >= 3) return finishPlayerTurn(prev, rolls)
        return {
          ...prev,
          playerTurn: { rolls, done: false },
          status: `Бросок ${rolls.length}/3. Сумма: ${sumRolls(rolls)}. Бросить ещё или остановиться?`,
        }
      })
    })
  }

  function playerStop() {
    if (rolling || rollLock.current) return
    setGame((prev) => {
      if (prev.phase !== 'player' || prev.playerTurn.rolls.length === 0) return prev
      return finishPlayerTurn(prev, prev.playerTurn.rolls)
    })
  }

  useEffect(() => {
    if (!playerName) return
    if (game.phase !== 'computer' || game.computerTurn.done) return
    if (rolling || rollLock.current) return

    const rolls = game.computerTurn.rolls
    const shouldRoll = computerShouldContinue(rolls)
    const delay = rolls.length === 0 ? 550 : 400

    const id = window.setTimeout(() => {
      if (!shouldRoll) {
        setGame((prev) => {
          if (prev.phase !== 'computer' || prev.computerTurn.done) return prev
          const doneRolls = prev.computerTurn.rolls
          const before = prev.computerScore
          const score = applyTurnScore(before, doneRolls)
          const result = describeTurnResult(before, doneRolls)
          const winner = decideWinner(prev.playerScore, score)

          const finishStatus =
            winner === 'player'
              ? `Компьютер: ${result}. Вы победили (${prev.playerScore} : ${score}).`
              : winner === 'computer'
                ? `Компьютер: ${result}. Победил компьютер (${prev.playerScore} : ${score}).`
                : `Компьютер: ${result}. Ничья (${prev.playerScore} : ${score}).`

          return {
            ...prev,
            phase: 'finished',
            computerScore: score,
            computerTurn: { rolls: doneRolls, done: true },
            winner,
            status: finishStatus,
          }
        })
        return
      }

      setGame((prev) => ({
        ...prev,
        status: `Компьютер бросает (${prev.computerTurn.rolls.length + 1}/3)…`,
      }))

      animateRoll((value) => {
        setGame((prev) => {
          if (prev.phase !== 'computer' || prev.computerTurn.done) return prev
          const nextRolls = [...prev.computerTurn.rolls, value]
          return {
            ...prev,
            computerTurn: { rolls: nextRolls, done: false },
            status: `Компьютер бросил ${value}. Сумма: ${sumRolls(nextRolls)}`,
          }
        })
      })
    }, delay)

    return () => window.clearTimeout(id)
  }, [game.phase, game.computerTurn, rolling, playerName])

  function handleSaveResult() {
    if (game.winner !== 'player' || resultSaved || !playerName) return
    setWinners(saveWinner(playerName, game.playerScore))
    setResultSaved(true)
  }

  function handleSkipSave() {
    setSaveSkipped(true)
  }

  function handleDeleteWinner(index: number) {
    setWinners(deleteWinner(index))
  }

  const playerCanRoll =
    Boolean(playerName) &&
    game.phase === 'player' &&
    !game.playerTurn.done &&
    game.playerTurn.rolls.length < 3 &&
    !rolling

  const playerCanStop =
    Boolean(playerName) &&
    game.phase === 'player' &&
    !game.playerTurn.done &&
    game.playerTurn.rolls.length > 0 &&
    !rolling

  const shownValue =
    diceValue ?? game.playerTurn.rolls.at(-1) ?? game.computerTurn.rolls.at(-1) ?? null

  const showSaveOffer =
    game.phase === 'finished' &&
    game.winner === 'player' &&
    !resultSaved &&
    !saveSkipped

  return (
    <div className="page">
      <header className="header">
        <h1>Двенадцать Модерн</h1>
        <p className="rules">
          До трёх бросков кости. Сумма меньше 12 — прибавляется к текущему
          счёту, равна 12 — ноль, больше 12 — вычитается из текущего счёта.
          Затем ход компьютера. Побеждает больший счёт.
        </p>
        {playerName && (
          <div className="profile">
            <span>
              Игрок: <strong>{playerName}</strong>
            </span>
            <button type="button" className="btn-ghost btn-small" onClick={openEditName}>
              Изменить имя
            </button>
          </div>
        )}
      </header>

      <section className="scores" aria-label="Счёт">
        <div>
          <span className="label">{playerName || 'Игрок'}</span>
          <strong>{game.playerScore}</strong>
        </div>
        <div>
          <span className="label">Компьютер</span>
          <strong>{game.computerScore}</strong>
        </div>
      </section>

      <div className="die-center">
        <Dice
          value={shownValue}
          rolling={rolling}
          spinKey={spinKey}
          onSettled={handleDieSettled}
        />
      </div>

      <section className="board">
        <div className="side">
          <h2>{playerName || 'Игрок'}</h2>
          <p className="rolls">{formatRolls(game.playerTurn.rolls)}</p>
          <p className="sum">
            {game.playerTurn.rolls.length
              ? `Сумма: ${sumRolls(game.playerTurn.rolls)}`
              : ' '}
          </p>
        </div>
        <div className="side">
          <h2>Компьютер</h2>
          <p className="rolls">{formatRolls(game.computerTurn.rolls)}</p>
          <p className="sum">
            {game.computerTurn.rolls.length
              ? `Сумма: ${sumRolls(game.computerTurn.rolls)}`
              : ' '}
          </p>
        </div>
      </section>

      <p className="status" role="status">
        {game.status}
      </p>

      <div className="actions">
        {game.phase === 'player' && (
          <>
            <button type="button" onClick={playerRoll} disabled={!playerCanRoll}>
              Бросить
            </button>
            <button type="button" onClick={playerStop} disabled={!playerCanStop}>
              Остановиться
            </button>
          </>
        )}

        {game.phase === 'finished' && (
          <button type="button" onClick={() => setConfirmNewGame(true)}>
            Новая игра
          </button>
        )}
      </div>

      {showSaveOffer && (
        <div className="save-offer">
          <p>
            Сохранить результат <strong>{game.playerScore}</strong> для{' '}
            <strong>{playerName}</strong>?
          </p>
          <div className="save-offer-actions">
            <button type="button" onClick={handleSaveResult}>
              Сохранить
            </button>
            <button type="button" className="btn-ghost" onClick={handleSkipSave}>
              Не сохранять
            </button>
          </div>
        </div>
      )}

      {resultSaved && <p className="saved">Результат сохранён.</p>}

      <section className="winners">
        <h2>Победители</h2>
        {winners.length === 0 ? (
          <p className="empty">Пока пусто</p>
        ) : (
          <ol>
            {winners.map((w, i) => (
              <li key={`${w.name}-${w.score}-${w.date}-${i}`}>
                <span className="place" aria-hidden="true">
                  {i + 1}
                </span>
                <span>
                  {w.name} — {w.score}{' '}
                  <span className="date">{w.date}</span>
                </span>
                <button
                  type="button"
                  className="btn-delete"
                  onClick={() => handleDeleteWinner(i)}
                  aria-label={`Удалить результат ${w.name}`}
                >
                  Удалить
                </button>
              </li>
            ))}
          </ol>
        )}
      </section>

      {showNameModal && (
        <div className="modal-backdrop" role="presentation">
          <form
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="name-modal-title"
            onSubmit={handleNameSubmit}
          >
            <h3 id="name-modal-title">
              {nameModalMode === 'enter' ? 'Как вас зовут?' : 'Изменить имя'}
            </h3>
            <p>
              {nameModalMode === 'enter'
                ? 'Имя сохранится в этом браузере и будет использоваться в списке победителей.'
                : 'Новое имя сохранится в профиле браузера.'}
            </p>
            <label className="modal-field">
              Имя
              <input
                type="text"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                maxLength={40}
                required
                autoFocus
              />
            </label>
            <div className="modal-actions">
              {nameModalMode === 'edit' && (
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => setShowNameModal(false)}
                >
                  Отмена
                </button>
              )}
              <button type="submit" disabled={!nameDraft.trim()}>
                {nameModalMode === 'enter' ? 'Начать' : 'Сохранить'}
              </button>
            </div>
          </form>
        </div>
      )}

      {confirmNewGame && (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={() => setConfirmNewGame(false)}
        >
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-game-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="new-game-title">Начать новую игру?</h3>
            <p>Текущий результат будет сброшен.</p>
            <div className="modal-actions">
              <button type="button" className="btn-ghost" onClick={() => setConfirmNewGame(false)}>
                Отмена
              </button>
              <button type="button" onClick={doStartNewGame}>
                Начать
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
