import { Check } from 'lucide-react'

import { PATTERNS, type PatternGroup } from '@/lib/generator'
import { cn } from '@/lib/utils'

const GROUPS: Array<{ id: PatternGroup; title: string; sub: string }> = [
  { id: 'quad', title: 'يوزرات رباعية', sub: '٤ خانات' },
  { id: 'semi', title: 'شبه ثلاثية', sub: 'تركيبات قريبة من الثلاثي' },
]

export function PatternPicker({
  value,
  onChange,
  disabled,
}: {
  value: string[]
  onChange: (next: string[]) => void
  disabled?: boolean
}) {
  const toggle = (id: string) => {
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id])
  }

  return (
    <div className="flex flex-col gap-5">
      {GROUPS.map((group) => {
        const items = PATTERNS.filter((p) => p.group === group.id)
        const allOn = items.every((p) => value.includes(p.id))
        return (
          <fieldset key={group.id} className="flex flex-col gap-2.5" disabled={disabled}>
            <div className="flex items-center justify-between gap-2">
              <legend className="text-sm font-semibold">
                {group.title}
                <span className="ms-2 text-xs font-normal text-muted-foreground">
                  {group.sub}
                </span>
              </legend>
              <button
                type="button"
                className="text-xs font-medium text-primary underline-offset-4 hover:underline disabled:opacity-50"
                onClick={() =>
                  onChange(
                    allOn
                      ? value.filter((v) => !items.some((p) => p.id === v))
                      : Array.from(new Set([...value, ...items.map((p) => p.id)])),
                  )
                }
              >
                {allOn ? 'إلغاء الكل' : 'تحديد الكل'}
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
              {items.map((p) => {
                const on = value.includes(p.id)
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(p.id)}
                    className={cn(
                      'group relative flex min-h-[4.25rem] flex-col items-start gap-1 rounded-xl border px-3 py-2.5 text-start transition-colors motion-reduce:transition-none',
                      'focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-50',
                      on
                        ? 'border-primary/70 bg-primary/10'
                        : 'border-border bg-secondary/40 hover:bg-secondary',
                    )}
                  >
                    <span className="flex w-full items-center justify-between gap-2">
                      <span className="text-sm font-semibold">{p.label}</span>
                      <span
                        className={cn(
                          'flex size-5 items-center justify-center rounded-md border transition-colors',
                          on
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-input',
                        )}
                        aria-hidden
                      >
                        {on && <Check className="size-3.5" strokeWidth={3} />}
                      </span>
                    </span>
                    <span className="flex flex-wrap gap-1.5">
                      {p.examples.map((ex) => (
                        <span
                          key={ex}
                          className="user-tag rounded bg-background/60 px-1.5 py-0.5 text-[0.72rem] text-muted-foreground"
                        >
                          {ex}
                        </span>
                      ))}
                    </span>
                    <span className="sr-only">{p.hint}</span>
                  </button>
                )
              })}
            </div>
          </fieldset>
        )
      })}
    </div>
  )
}
