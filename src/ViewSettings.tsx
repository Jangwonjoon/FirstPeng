import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import './view-settings.css'

const storageKey = 'firstpeng.view.v1'
const settingsId = 'view-settings'
const sizeOptions = [
  { value: 1, label: '기본' },
  { value: 1.15, label: '크게' },
  { value: 1.3, label: '아주 크게' },
] as const

interface ViewPreferences {
  fontScale: (typeof sizeOptions)[number]['value']
  highContrast: boolean
  reduceMotion: boolean
}

function initialPreferences(): ViewPreferences {
  const root = document.documentElement
  const appliedScale = Number(root.style.getPropertyValue('--font-scale'))
  const defaultMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

  return {
    fontScale: sizeOptions.find(({ value }) => value === appliedScale)?.value ?? 1,
    highContrast: root.classList.contains('hc'),
    reduceMotion: root.dataset.reduceMotion === undefined ? defaultMotion : root.dataset.reduceMotion === 'true',
  }
}

function applyPreferences(preferences: ViewPreferences) {
  const root = document.documentElement
  root.style.setProperty('--font-scale', String(preferences.fontScale))
  root.classList.toggle('hc', preferences.highContrast)
  root.dataset.reduceMotion = String(preferences.reduceMotion)

  try {
    localStorage.setItem(storageKey, JSON.stringify(preferences))
  } catch {
    // The chosen settings still apply when browser storage is blocked.
  }
}

interface SettingSwitchProps {
  id: string
  label: string
  description: string
  checked: boolean
  onToggle: () => void
}

function SettingSwitch({ id, label, description, checked, onToggle }: SettingSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={`${id}-label`}
      aria-describedby={`${id}-description`}
      className="view-setting-switch"
      onClick={onToggle}
    >
      <span className="view-setting-switch-copy">
        <strong id={`${id}-label`}>{label}</strong>
        <span id={`${id}-description`}>{description}</span>
      </span>
      <span className="view-setting-switch-track" aria-hidden="true"><span /></span>
    </button>
  )
}

export default function ViewSettings() {
  const [preferences, setPreferences] = useState(initialPreferences)
  const [open, setOpen] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const wrapper = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  function closeAndRestoreFocus() {
    setOpen(false)
    trigger.current?.focus()
  }

  useEffect(() => {
    if (!open) return

    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      const fromSettings = event.target instanceof Node && wrapper.current?.contains(event.target)
      if (!fromSettings && document.querySelector('[role="dialog"]')) return
      event.preventDefault()
      closeAndRestoreFocus()
    }

    function onPointerDown(event: PointerEvent) {
      if (window.matchMedia?.('(min-width: 48rem)').matches && event.target instanceof Node && !wrapper.current?.contains(event.target)) {
        setOpen(false)
      }
    }

    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown)
    }
  }, [open])

  function update(next: ViewPreferences, message: string) {
    applyPreferences(next)
    setPreferences(next)
    setAnnouncement(message)
  }

  return (
    <div className="view-settings" ref={wrapper} data-view-settings>
      <button
        className="view-settings-button"
        type="button"
        ref={trigger}
        aria-label="보기 설정: 글자 크기, 고대비"
        aria-expanded={open}
        aria-controls={settingsId}
        onClick={() => setOpen((show) => !show)}
      >
        <span className="view-settings-icon" aria-hidden="true">가</span>
        <span className="view-settings-button-label">보기 설정</span>
      </button>

      <section className="view-settings-panel" id={settingsId} aria-label="보기 설정" hidden={!open}>
        <div className="view-settings-heading">
          <h2>보기 설정</h2>
          <button className="view-settings-close" type="button" aria-label="보기 설정 닫기" onClick={closeAndRestoreFocus}>
            <X size={20} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>
        <div className="view-settings-size">
          <p id="view-settings-text-size">글자 크기</p>
          <div className="view-settings-options" role="group" aria-labelledby="view-settings-text-size">
            {sizeOptions.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-pressed={preferences.fontScale === value}
                onClick={() => update({ ...preferences, fontScale: value }, `글자 크기 ${label}`)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <SettingSwitch
          id="view-settings-contrast"
          label="고대비"
          description="회색 글자를 검정으로, 테두리를 굵게"
          checked={preferences.highContrast}
          onToggle={() => update({ ...preferences, highContrast: !preferences.highContrast }, `고대비 ${preferences.highContrast ? '끔' : '켬'}`)}
        />
        <SettingSwitch
          id="view-settings-motion"
          label="움직임 줄이기"
          description="투표 막대와 펼침 효과를 끄고 바로 보여줘요."
          checked={preferences.reduceMotion}
          onToggle={() => update({ ...preferences, reduceMotion: !preferences.reduceMotion }, `움직임 줄이기 ${preferences.reduceMotion ? '끔' : '켬'}`)}
        />
        <p className="view-settings-note">이 기기에 저장돼요.</p>
      </section>
      <div className="sr-only" aria-live="polite" aria-atomic="true">{announcement}</div>
    </div>
  )
}
