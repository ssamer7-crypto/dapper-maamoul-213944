import { useMemo, useState } from 'react'
import { Copy, Inbox, RefreshCw, Search, Trash2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { Item, ItemStatus, VaultEntry } from '@/hooks/use-hunter'
import type { CheckReason } from '@/lib/roblox-rules'
import { cn } from '@/lib/utils'

const PAGE = 300

const REASON_LABEL: Record<CheckReason, string> = {
  valid: 'قبله Roblox',
  'in-use': 'مستخدم',
  rejected: 'مرفوض من Roblox',
  'rate-limited': 'حد الطلبات',
  network: 'خطأ اتصال',
  'bad-response': 'رد غير متوقع',
}

const STATUS_STYLE: Record<ItemStatus, string> = {
  available: 'border-ok/40 bg-ok/10 text-ok',
  taken: 'border-border bg-secondary/40 text-muted-foreground',
  uncertain: 'border-unsure/40 bg-unsure/10 text-unsure',
  pending: 'border-dashed border-border text-muted-foreground/70',
}

type TabId = 'available' | 'taken' | 'uncertain' | 'all' | 'vault'

export function ResultsPanel({
  items,
  vault,
  onCopy,
  onRecheckUncertain,
  onClearVault,
  running,
}: {
  items: Item[]
  vault: VaultEntry[]
  onCopy: (names: string[], label: string) => void
  onRecheckUncertain: () => void
  onClearVault: () => void
  running: boolean
}) {
  const [tab, setTab] = useState<TabId>('available')
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE)

  const q = query.trim().toLowerCase()
  const groups = useMemo(() => {
    const match = (n: string) => !q || n.includes(q)
    return {
      available: items.filter((i) => i.s === 'available' && match(i.n)),
      taken: items.filter((i) => i.s === 'taken' && match(i.n)),
      uncertain: items.filter((i) => i.s === 'uncertain' && match(i.n)),
      all: items.filter((i) => match(i.n)),
      vault: vault.filter((v) => match(v.n)),
    }
  }, [items, vault, q])

  const counts = {
    available: items.filter((i) => i.s === 'available').length,
    taken: items.filter((i) => i.s === 'taken').length,
    uncertain: items.filter((i) => i.s === 'uncertain').length,
    all: items.length,
    vault: vault.length,
  }

  const tabs: Array<{ id: TabId; label: string; dot?: string }> = [
    { id: 'available', label: 'متاح', dot: 'bg-ok' },
    { id: 'taken', label: 'مستخدم', dot: 'bg-taken' },
    { id: 'uncertain', label: 'غير مؤكد', dot: 'bg-unsure' },
    { id: 'all', label: 'الكل' },
    { id: 'vault', label: 'المحفوظة' },
  ]

  return (
    <section
      aria-labelledby="results-title"
      className="rounded-2xl border bg-card/80 p-4 sm:p-5"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id="results-title" className="text-base font-bold">
          النتائج
        </h2>
        <label className="relative w-full min-[480px]:w-56">
          <span className="sr-only">ابحث في النتائج</span>
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setLimit(PAGE)
            }}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="بحث…"
            className="h-10 w-full rounded-lg border border-input bg-background/60 ps-9 pe-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          />
        </label>
      </div>

      <Tabs
        dir="rtl"
        value={tab}
        onValueChange={(v) => {
          setTab(v as TabId)
          setLimit(PAGE)
        }}
      >
        <div className="-mx-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <TabsList className="h-10 w-max min-w-full justify-start bg-secondary/60">
            {tabs.map((t) => (
              <TabsTrigger key={t.id} value={t.id} className="h-full flex-none px-3">
                {t.dot && <span className={cn('size-2 rounded-full', t.dot)} aria-hidden />}
                {t.label}
                <span className="rounded-full bg-background/60 px-1.5 text-[0.7rem] tabular-nums">
                  {counts[t.id]}
                </span>
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        {(['available', 'taken', 'uncertain', 'all'] as const).map((id) => {
          const list = groups[id]
          return (
            <TabsContent key={id} value={id} className="mt-3">
              {id === 'available' && list.length > 0 && (
                <Toolbar>
                  <Button
                    size="sm"
                    onClick={() => onCopy(list.map((i) => i.n), 'المتاحة')}
                  >
                    <Copy /> نسخ {list.length} يوزر متاح
                  </Button>
                </Toolbar>
              )}
              {id === 'uncertain' && counts.uncertain > 0 && (
                <Toolbar>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={onRecheckUncertain}
                    disabled={running}
                  >
                    <RefreshCw /> إعادة فحص غير المؤكد
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    لم يتمكن Roblox من تأكيد هذه الأسماء، لذلك لا تُعرض كمتاحة.
                  </p>
                </Toolbar>
              )}
              {list.length === 0 ? (
                <Empty tab={id} hasItems={items.length > 0} filtered={!!q} />
              ) : (
                <NameGrid
                  items={list.slice(0, limit)}
                  showReason={id !== 'available'}
                  onCopy={onCopy}
                />
              )}
              {list.length > limit && (
                <div className="mt-3 flex justify-center">
                  <Button variant="ghost" size="sm" onClick={() => setLimit((l) => l + PAGE)}>
                    عرض المزيد ({list.length - limit})
                  </Button>
                </div>
              )}
            </TabsContent>
          )
        })}

        <TabsContent value="vault" className="mt-3">
          {groups.vault.length > 0 && (
            <Toolbar>
              <Button
                size="sm"
                onClick={() => onCopy(groups.vault.map((v) => v.n), 'المحفوظة')}
              >
                <Copy /> نسخ الكل
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-muted-foreground"
                onClick={() => {
                  if (window.confirm('حذف كل اليوزرات المحفوظة من هذا الجهاز؟')) onClearVault()
                }}
              >
                <Trash2 /> مسح المحفوظة
              </Button>
            </Toolbar>
          )}
          <p className="mb-3 text-xs text-muted-foreground">
            كل يوزر يظهر متاحاً يُحفظ هنا تلقائياً على هذا الجهاز، حتى بعد بدء دفعة جديدة. قد
            يسجّله شخص آخر لاحقاً، فاحرص على استخدامه بسرعة.
          </p>
          {groups.vault.length === 0 ? (
            <Empty tab="vault" hasItems={vault.length > 0} filtered={!!q} />
          ) : (
            <NameGrid
              items={groups.vault.slice(0, limit).map((v) => ({
                n: v.n,
                s: 'available' as const,
                a: 0,
                t: v.t,
              }))}
              showReason={false}
              showTime
              onCopy={onCopy}
            />
          )}
        </TabsContent>
      </Tabs>
    </section>
  )
}

function Toolbar({ children }: { children: React.ReactNode }) {
  return <div className="mb-3 flex flex-wrap items-center gap-2">{children}</div>
}

function NameGrid({
  items,
  showReason,
  showTime,
  onCopy,
}: {
  items: Item[]
  showReason: boolean
  showTime?: boolean
  onCopy: (names: string[], label: string) => void
}) {
  return (
    <ul className="grid grid-cols-2 gap-2 min-[480px]:grid-cols-3 lg:grid-cols-4">
      {items.map((item) => {
        const copyable = item.s === 'available'
        const content = (
          <>
            <span className="flex w-full items-center justify-between gap-1">
              <span className="user-tag truncate text-[0.95rem] font-bold">{item.n}</span>
              {copyable && <Copy className="size-3.5 shrink-0 opacity-70" aria-hidden />}
              {item.s === 'pending' && (
                <span className="scan-dot size-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
              )}
            </span>
            {showReason && item.s !== 'pending' && item.r && (
              <span className="text-[0.68rem] leading-tight opacity-80">
                {item.s === 'available' ? 'متاح' : REASON_LABEL[item.r]}
                {item.r === 'rejected' && item.c !== undefined ? ` · ${item.c}` : ''}
              </span>
            )}
            {item.s === 'pending' && (
              <span className="text-[0.68rem] leading-tight">
                {item.r === 'rate-limited'
                  ? 'بانتظار حد Roblox'
                  : item.a > 0
                    ? `إعادة محاولة ${item.a}`
                    : 'بالانتظار'}
              </span>
            )}
            {showTime && item.t && (
              <span className="text-[0.68rem] leading-tight opacity-70">
                {new Date(item.t).toLocaleString('ar', {
                  dateStyle: 'short',
                  timeStyle: 'short',
                })}
              </span>
            )}
          </>
        )
        const base = cn(
          'flex min-h-12 w-full flex-col items-start justify-center gap-0.5 rounded-lg border px-2.5 py-1.5 text-start',
          STATUS_STYLE[item.s],
        )
        return (
          <li key={item.n}>
            {copyable ? (
              <button
                type="button"
                className={cn(
                  base,
                  'transition-colors hover:bg-ok/20 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none active:scale-[0.98] motion-reduce:transition-none',
                )}
                onClick={() => onCopy([item.n], item.n)}
                aria-label={`نسخ ${item.n}`}
              >
                {content}
              </button>
            ) : (
              <div className={base}>{content}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function Empty({
  tab,
  hasItems,
  filtered,
}: {
  tab: TabId
  hasItems: boolean
  filtered: boolean
}) {
  let text = 'لا توجد نتائج بعد. اختر الأنماط ثم اضغط «بدء».'
  if (filtered) text = 'لا توجد أسماء تطابق البحث.'
  else if (tab === 'vault') text = 'لم يُحفظ أي يوزر متاح بعد.'
  else if (hasItems && tab === 'available') text = 'لم يظهر أي يوزر متاح حتى الآن.'
  else if (hasItems && tab === 'uncertain') text = 'لا توجد نتائج غير مؤكدة.'
  else if (hasItems && tab === 'taken') text = 'لا توجد أسماء مستخدمة حتى الآن.'
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">
      <Inbox className="size-6 opacity-60" aria-hidden />
      {text}
    </div>
  )
}
