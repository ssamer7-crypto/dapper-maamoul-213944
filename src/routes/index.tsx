import { useEffect, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import {
  CheckCircle2,
  Copy,
  Crosshair,
  Hourglass,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Trash2,
  WifiOff,
  Zap,
} from 'lucide-react'
import { toast } from 'sonner'

import { PatternPicker } from '@/components/hunter/pattern-picker'
import { ResultsPanel } from '@/components/hunter/results-panel'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { MAX_BATCH, useHunter, type RunState } from '@/hooks/use-hunter'
import { copyText } from '@/lib/storage'
import { cn } from '@/lib/utils'

export const Route = createFileRoute('/')({
  component: Home,
})

const PRESETS = [100, 250, 500, 1000]

function Home() {
  const h = useHunter()
  const [countText, setCountText] = useState(String(h.settings.count))

  useEffect(() => {
    setCountText(String(h.settings.count))
  }, [h.settings.count])

  const { setOnDone } = h
  useEffect(() => {
    setOnDone((s) => {
      const available = s.items.find((i) => i.s === 'available')
      if (available) {
        toast.success('تم العثور على يوزر متاح!', {
          description: available.n,
          duration: 10000,
        })
        try {
          const AudioContextClass = window.AudioContext
          if (AudioContextClass) {
            const audio = new AudioContextClass()
            const oscillator = audio.createOscillator()
            const gain = audio.createGain()
            oscillator.type = 'sine'
            oscillator.frequency.value = 880
            gain.gain.setValueAtTime(0.0001, audio.currentTime)
            gain.gain.exponentialRampToValueAtTime(0.18, audio.currentTime + 0.03)
            gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.45)
            oscillator.connect(gain)
            gain.connect(audio.destination)
            oscillator.start()
            oscillator.stop(audio.currentTime + 0.46)
            oscillator.onended = () => void audio.close()
          }
        } catch {
          // Keep the visual notification if browser audio is unavailable.
        }
        return
      }
      const unsure = s.items.filter((i) => i.s === 'uncertain').length
      toast.success('اكتمل الفحص', {
        description: '0 متاح · ' + unsure + ' غير مؤكد من أصل ' + s.items.length,
      })
    })
  }, [setOnDone])

  const runState: RunState = h.session?.runState ?? 'idle'
  const running = runState === 'running'
  const canResume =
    !running && !!h.session && h.stats.pending > 0 && runState !== 'done'
  const availableNames = (h.session?.items ?? [])
    .filter((i) => i.s === 'available')
    .map((i) => i.n)

  const handleCopy = async (names: string[], label: string) => {
    if (names.length === 0) return
    const ok = await copyText(names.join('\n'))
    if (ok)
      toast.success(
        names.length === 1 ? `تم نسخ ${label}` : `تم نسخ ${names.length} يوزر`,
      )
    else toast.error('تعذر النسخ تلقائياً، حدّد الأسماء وانسخها يدوياً.')
  }

  const handleStart = () => {
    const count = Number.parseInt(countText, 10)
    if (!Number.isFinite(count) || count < 1) {
      toast.error('أدخل عدداً بين 1 و 1000')
      return
    }
    if (h.settings.patterns.length === 0) {
      toast.error('اختر نمطاً واحداً على الأقل')
      return
    }
    if (
      h.session &&
      h.stats.pending > 0 &&
      !window.confirm(
        'لديك دفعة لم تكتمل. بدء دفعة جديدة سيستبدلها (اليوزرات المتاحة تبقى في المحفوظة). متابعة؟',
      )
    )
      return
    const clamped = Math.min(MAX_BATCH, count)
    h.setSettings({ count: clamped })
    const { generated } = h.start({ ...h.settings, count: clamped })
    if (generated === 0) {
      toast.error('لا توجد أسماء جديدة لهذه الأنماط', {
        description: 'جرّب أنماطاً أخرى أو امسح سجل الأسماء المفحوصة.',
      })
    } else if (generated < clamped) {
      toast.info(`تم توليد ${generated} اسم فقط`, {
        description: 'نفدت التركيبات الجديدة لهذه الأنماط.',
      })
    }
  }

  const done = h.stats.total - h.stats.pending
  const pct = h.stats.total ? (done / h.stats.total) * 100 : 0
  const etaMin =
    running && h.rate > 0 ? Math.ceil(h.stats.pending / h.rate) : null

  return (
    <div className="hunter-bg flex min-h-screen flex-col [min-height:100dvh]">
      <header className="glass safe-top sticky top-0 z-30 border-b border-border/60">
        <div className="safe-x mx-auto flex max-w-content items-center justify-between gap-3 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-[0_0_24px_-4px_var(--primary)]">
              <Crosshair className="size-5" strokeWidth={2.5} />
            </span>
            <div className="leading-tight">
              <p
                className="font-user text-[0.95rem] font-extrabold tracking-tight"
                dir="ltr"
              >
                ROBLOX USER HUNTER
              </p>
              <p className="text-[0.7rem] text-muted-foreground">
                صائد اليوزرات النادرة
              </p>
            </div>
          </div>
          <StatusPill
            state={runState}
            cooldown={h.cooldownLeft}
            hydrated={h.hydrated}
          />
        </div>
      </header>

      <main className="safe-x mx-auto w-full max-w-content flex-1 pt-6 pb-40 sm:pt-10">
        <section className="mb-6 sm:mb-8">
          <h1 className="font-display text-[1.7rem] leading-tight font-bold text-balance sm:text-4xl">
            اصطد يوزرات <span className="text-primary">رباعية وشبه ثلاثية</span>{' '}
            في Roblox
          </h1>
          <p className="mt-2 max-w-reading text-sm text-muted-foreground sm:text-base">
            ولّد حتى {MAX_BATCH} اسم في الدفعة وافحصها مباشرة عبر نظام التحقق
            الرسمي في صفحة تسجيل Roblox، بدون تسجيل دخول وبدون نتائج وهمية.
          </p>
          <ul className="mt-4 flex flex-wrap gap-2 text-xs">
            {[
              { icon: ShieldCheck, t: 'تحقق رسمي من Roblox' },
              { icon: Zap, t: 'فحص تلقائي بدون حساب' },
              { icon: Hourglass, t: 'يحترم حدود الطلبات' },
            ].map(({ icon: Icon, t }) => (
              <li
                key={t}
                className="flex items-center gap-1.5 rounded-full border bg-card/60 px-3 py-1 text-muted-foreground"
              >
                <Icon className="size-3.5 text-primary" aria-hidden /> {t}
              </li>
            ))}
          </ul>
        </section>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,23rem)_minmax(0,1fr)] lg:items-start">
          {/* Settings */}
          <section
            aria-labelledby="settings-title"
            className="rounded-2xl border bg-card/80 p-4 sm:p-5 lg:sticky lg:top-24"
          >
            <h2 id="settings-title" className="mb-4 text-base font-bold">
              إعدادات التوليد
            </h2>

            <PatternPicker
              value={h.settings.patterns}
              onChange={(patterns) => h.setSettings({ patterns })}
              disabled={running}
            />

            <div className="mt-5 border-t pt-4">
              <label htmlFor="count" className="text-sm font-semibold">
                عدد الأسماء في الدفعة
              </label>
              <div className="mt-2 flex items-center gap-2">
                <input
                  id="count"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="off"
                  value={countText}
                  disabled={running}
                  onChange={(e) =>
                    setCountText(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))
                  }
                  onBlur={() => {
                    const n = Number.parseInt(countText, 10)
                    const clamped = Number.isFinite(n)
                      ? Math.min(MAX_BATCH, Math.max(1, n))
                      : h.settings.count
                    setCountText(String(clamped))
                    h.setSettings({ count: clamped })
                  }}
                  className="font-user h-11 w-24 rounded-lg border border-input bg-background/60 px-3 text-center font-bold tabular-nums outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50"
                />
                <div className="grid flex-1 grid-cols-4 gap-1.5">
                  {PRESETS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      disabled={running}
                      onClick={() => {
                        setCountText(String(p))
                        h.setSettings({ count: p })
                      }}
                      className={cn(
                        'font-user h-11 rounded-lg border text-sm font-bold tabular-nums transition-colors disabled:opacity-50 motion-reduce:transition-none',
                        String(p) === countText
                          ? 'border-primary/70 bg-primary/10 text-primary'
                          : 'bg-secondary/40 hover:bg-secondary',
                      )}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-4 flex items-start justify-between gap-3 rounded-xl bg-secondary/40 p-3">
              <label htmlFor="skip-seen" className="text-sm">
                <span className="font-semibold">تخطي الأسماء المفحوصة سابقاً</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  {h.seenCount.toLocaleString('en-US')} اسم في السجل على هذا الجهاز
                  {h.seenCount > 0 && (
                    <>
                      {' · '}
                      <button
                        type="button"
                        className="text-primary underline-offset-4 hover:underline"
                        onClick={() => {
                          if (window.confirm('مسح سجل الأسماء المفحوصة؟')) h.clearSeen()
                        }}
                      >
                        مسح السجل
                      </button>
                    </>
                  )}
                </span>
              </label>
              <Switch
                id="skip-seen"
                checked={h.settings.skipSeen}
                onCheckedChange={(v) => h.setSettings({ skipSeen: v })}
                className="mt-1"
              />
            </div>
          </section>

          {/* Progress + results */}
          <div className="flex min-w-0 flex-col gap-5">
            {h.restored && h.session && !running && (
              <Banner tone="primary" icon={RotateCcw}>
                تمت استعادة تقدمك: {done} من {h.stats.total} اسم تم فحصها. اضغط
                «استكمال» لمتابعة الفحص من حيث توقفت.
              </Banner>
            )}
            {h.connectionIssue && (
              <Banner tone="unsure" icon={WifiOff}>
                {running
                  ? 'انقطع الاتصال مؤقتاً — تتم إعادة المحاولة تلقائياً دون احتساب أي نتيجة.'
                  : 'تعذر الاتصال بعد عدة محاولات، فتوقف الفحص مؤقتاً. تحقق من الإنترنت ثم اضغط «استكمال».'}
              </Banner>
            )}
            {h.cooldownLeft > 0 && running && (
              <Banner tone="unsure" icon={Hourglass}>
                طلب Roblox التمهل لحماية خوادمه. يُستأنف الفحص تلقائياً بعد{' '}
                <span className="font-user font-bold tabular-nums">
                  {h.cooldownLeft}
                </span>{' '}
                ثانية.
              </Banner>
            )}
            {h.hydrated && !h.persistent && (
              <Banner tone="unsure" icon={WifiOff}>
                المتصفح يمنع التخزين المحلي (ربما الوضع الخاص في Safari)، لذلك لن
                يُحفظ التقدم عند تحديث الصفحة.
              </Banner>
            )}

            <section
              aria-labelledby="progress-title"
              className="rounded-2xl border bg-card/80 p-4 sm:p-5"
            >
              <div className="flex items-baseline justify-between gap-3">
                <h2 id="progress-title" className="text-base font-bold">
                  التقدم
                </h2>
                <p className="font-user text-sm tabular-nums text-muted-foreground" dir="ltr">
                  {done.toLocaleString('en-US')} / {h.stats.total.toLocaleString('en-US')}
                </p>
              </div>

              <SegmentBar stats={h.stats} />
              <p className="sr-only" aria-live="polite">
                تم فحص {Math.round(pct)} بالمئة
              </p>

              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <Stat label="متاح" value={h.stats.available} tone="ok" />
                <Stat label="مستخدم" value={h.stats.taken} tone="taken" />
                <Stat label="غير مؤكد" value={h.stats.uncertain} tone="unsure" />
                <Stat label="المتبقي" value={h.stats.pending} tone="muted" />
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span>
                  السرعة:{' '}
                  <span className="font-user tabular-nums text-foreground">
                    {running ? h.rate : 0}
                  </span>{' '}
                  اسم/دقيقة
                </span>
                {etaMin !== null && h.stats.pending > 0 && (
                  <span>الوقت المتبقي ≈ {etaMin} دقيقة</span>
                )}
                {h.session && !running && (
                  <button
                    type="button"
                    className="flex items-center gap-1 hover:text-foreground"
                    onClick={() => {
                      if (window.confirm('مسح الدفعة الحالية ونتائجها؟ (المحفوظة لن تُحذف)'))
                        h.clearSession()
                    }}
                  >
                    <Trash2 className="size-3.5" /> مسح الدفعة
                  </button>
                )}
              </div>
            </section>

            <ResultsPanel
              items={h.session?.items ?? []}
              vault={h.vault}
              onCopy={handleCopy}
              onRecheckUncertain={() => {
                const n = h.recheckUncertain()
                if (n) toast.info(`إعادة فحص ${n} اسم غير مؤكد`)
              }}
              onClearVault={h.clearVault}
              running={running}
            />

            <section className="rounded-2xl border border-dashed p-4 text-xs leading-relaxed text-muted-foreground">
              <h2 className="mb-1.5 text-sm font-semibold text-foreground">
                كيف نتحقق؟
              </h2>
              <p>
                يمر كل اسم بخطوتين عبر واجهات Roblox العامة: بحث جماعي عن الحسابات
                الموجودة، ثم نفس فحص الاسم الذي تُجريه صفحة إنشاء الحساب في Roblox.
                لا يُعرض الاسم «متاحاً» إلا إذا قبله Roblox صراحةً. أي خطأ اتصال أو
                حد طلبات يُعاد تلقائياً، وإن تعذّر التأكيد يُصنَّف «غير مؤكد». الأسماء
                التي يرفضها Roblox لأسباب أخرى (مثل عدم الملاءمة) تُصنَّف ضمن
                «مستخدم». الإتاحة تعني لحظة الفحص فقط، وقد يسجّل أحدهم الاسم بعدها.
              </p>
            </section>
          </div>
        </div>
      </main>

      {/* Action bar */}
      <nav
        aria-label="التحكم بالفحص"
        className="glass safe-bottom safe-x fixed inset-x-0 bottom-0 z-40 border-t border-border/60 pt-3"
      >
        <div className="mx-auto grid max-w-content grid-cols-4 gap-2 sm:flex sm:justify-end">
          <ActionButton
            icon={Play}
            label="بدء"
            onClick={handleStart}
            disabled={running || !h.hydrated}
            primary
          />
          <ActionButton
            icon={Pause}
            label="إيقاف"
            onClick={h.pause}
            disabled={!running}
          />
          <ActionButton
            icon={RotateCcw}
            label="استكمال"
            onClick={h.resume}
            disabled={!canResume}
          />
          <ActionButton
            icon={Copy}
            label={
              availableNames.length
                ? `نسخ المتاحة (${availableNames.length})`
                : 'نسخ المتاحة'
            }
            shortLabel="نسخ"
            onClick={() => handleCopy(availableNames, 'المتاحة')}
            disabled={availableNames.length === 0}
          />
        </div>
      </nav>
    </div>
  )
}

function ActionButton({
  icon: Icon,
  label,
  shortLabel,
  onClick,
  disabled,
  primary,
}: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  shortLabel?: string
  onClick: () => void
  disabled?: boolean
  primary?: boolean
}) {
  return (
    <Button
      onClick={onClick}
      disabled={disabled}
      variant={primary ? 'default' : 'secondary'}
      aria-label={label}
      className={cn(
        'h-14 flex-col gap-1 rounded-xl px-2 text-xs font-semibold sm:h-11 sm:flex-row sm:gap-2 sm:px-5 sm:text-sm',
        primary && 'shadow-[0_0_28px_-8px_var(--primary)]',
      )}
    >
      <Icon className="size-5 sm:size-4" />
      <span className="sm:hidden">{shortLabel ?? label}</span>
      <span className="hidden sm:inline">{label}</span>
    </Button>
  )
}

function StatusPill({
  state,
  cooldown,
  hydrated,
}: {
  state: RunState
  cooldown: number
  hydrated: boolean
}) {
  if (!hydrated) return null
  const map: Record<RunState, { t: string; cls: string }> = {
    idle: { t: 'جاهز', cls: 'text-muted-foreground' },
    running: { t: 'جارٍ الفحص', cls: 'text-primary' },
    paused: { t: 'متوقف مؤقتاً', cls: 'text-unsure' },
    done: { t: 'اكتمل', cls: 'text-ok' },
  }
  const v =
    state === 'running' && cooldown > 0
      ? { t: `تمهّل ${cooldown}ث`, cls: 'text-unsure' }
      : map[state]
  return (
    <span
      className={cn(
        'flex items-center gap-1.5 rounded-full border bg-card/70 px-3 py-1 text-xs font-semibold',
        v.cls,
      )}
      aria-live="polite"
    >
      {state === 'done' ? (
        <CheckCircle2 className="size-3.5" />
      ) : (
        <span
          className={cn(
            'size-2 rounded-full bg-current',
            state === 'running' && 'scan-dot',
          )}
          aria-hidden
        />
      )}
      {v.t}
    </span>
  )
}

function SegmentBar({
  stats,
}: {
  stats: { total: number; available: number; taken: number; uncertain: number }
}) {
  const w = (n: number) => (stats.total ? `${(n / stats.total) * 100}%` : '0%')
  return (
    <div
      className="mt-3 flex h-3 w-full overflow-hidden rounded-full bg-secondary"
      role="presentation"
    >
      <div className="h-full bg-ok transition-[width] duration-500 motion-reduce:transition-none" style={{ width: w(stats.available) }} />
      <div className="h-full bg-taken/80 transition-[width] duration-500 motion-reduce:transition-none" style={{ width: w(stats.taken) }} />
      <div className="h-full bg-unsure transition-[width] duration-500 motion-reduce:transition-none" style={{ width: w(stats.uncertain) }} />
    </div>
  )
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string
  value: number
  tone: 'ok' | 'taken' | 'unsure' | 'muted'
}) {
  const tones = {
    ok: 'text-ok border-ok/30 bg-ok/5',
    taken: 'text-taken border-taken/30 bg-taken/5',
    unsure: 'text-unsure border-unsure/30 bg-unsure/5',
    muted: 'text-foreground border-border bg-secondary/30',
  }
  return (
    <div className={cn('rounded-xl border px-3 py-2.5', tones[tone])}>
      <p className="text-xs font-medium opacity-90">{label}</p>
      <p className="font-user text-2xl font-extrabold tabular-nums">
        {value.toLocaleString('en-US')}
      </p>
    </div>
  )
}

function Banner({
  tone,
  icon: Icon,
  children,
}: {
  tone: 'primary' | 'unsure'
  icon: React.ComponentType<{ className?: string }>
  children: React.ReactNode
}) {
  return (
    <div
      role="status"
      className={cn(
        'flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm',
        tone === 'primary'
          ? 'border-primary/40 bg-primary/10'
          : 'border-unsure/40 bg-unsure/10',
      )}
    >
      <Icon
        className={cn(
          'mt-0.5 size-4 shrink-0',
          tone === 'primary' ? 'text-primary' : 'text-unsure',
        )}
      />
      <p>{children}</p>
    </div>
  )
}
