<script lang="ts">
  import Chevron from '../components/Chevron.svelte'
  import NightSheet from '../components/NightSheet.svelte'
  import LunchSheet from '../components/LunchSheet.svelte'
  import { chicken, loadChicken, lunchOn, lunchText } from '../lib/chicken.svelte'
  import TypeWeekSheet from '../components/TypeWeekSheet.svelte'
  import { api } from '../lib/api'
  import { withOptions } from '../lib/format'
  import { weekBalance } from '../lib/suggest'
  import { addDays, rangeLabel, shortDate, today, weekDays, weekdayIndex, weekdayName } from '../lib/dates'
  import { loadMeals, meals } from '../lib/meals.svelte'
  import { copyWeek, describe, entryFor, loadWeek, moveNight, plan, putNight } from '../lib/plan.svelte'
  import { freezer, loadFreezer, loadReview, review } from '../lib/review.svelte'
  import { app } from '../lib/state.svelte'
  import { currentPlan, loadPlans, planHolding, plans, setPlanNights, startPlan } from '../lib/plans.svelte'
  import type { Day, PlanEntry } from '../lib/types'

  let { start: requested }: { start: Day } = $props()

  // The plan: started whenever we chose, as many nights as we said. No date: the current (newest) one.
  const todayDay = today()
  const run = $derived(requested ? (plans.list.find((p) => p.start === requested) ?? planHolding(requested)) : currentPlan())
  const start = $derived(run?.start ?? todayDay)
  const days = $derived(run ? weekDays(run.start, run.nights) : [])
  const at = $derived(run ? plans.list.findIndex((p) => p.id === run.id) : -1)
  const older = $derived(at >= 0 ? plans.list[at + 1] : undefined)
  const newer = $derived(at > 0 ? plans.list[at - 1] : undefined)
  const isCurrent = $derived(at === 0)
  const others = $derived(app.household?.members.filter((m) => !m.me) ?? [])
  const entries = $derived(plan.weeks[start] ?? [])
  const planned = $derived(entries.length)

  let open = $state<Day | null>(null) // the night's sheet (options, note, move)
  let typing = $state(false)
  let notice = $state('')
  let busy = $state(false)

  $effect(() => {
    void loadMeals()
  })
  // Plans may have changed on the other phone: fetch them whenever we look at one.
  $effect(() => {
    void requested
    void loadPlans()
  })
  $effect(() => {
    if (run) void loadWeek(run.start, run.nights)
  })
  // My lunch for each day of the plan.
  $effect(() => {
    if (run) void loadChicken({ from: run.start, to: run.end })
  })
  const flavours = $derived(chicken.data?.flavours ?? [])
  let lunchFor = $state<Day | null>(null) // the lunch sheet's day

  /** Leftovers on offer for a day's lunch: the dinner the night before, "Monday's fried rice". */
  function leftoverFrom(day: Day): string | null {
    const before = addDays(day, -1)
    const entry = entryFor(start, before)
    if (!entry || (entry.kind !== 'dish' && entry.kind !== 'freezer')) return null
    const words = lineText(entry) || entry.raw || ''
    return words ? `${weekdayName(before)}'s ${words.replace(/^./, (c) => c.toLowerCase())}` : null
  }
  $effect(() => {
    void loadReview()
    void loadFreezer()
  })
  const frozenPortions = $derived(freezer.items.reduce((n, f) => n + f.portions, 0))

  // Free nights in the plan from today (what Ideas offers to fill), and the plan's balance.
  const freeNights = $derived(days.filter((d) => d >= todayDay && !entries.some((e) => e.date === d)))
  const balance = $derived(weekBalance(entries.filter((e) => days.includes(e.date)), meals.list))
  const repeatsText = $derived(balance.repeats.length ? `${balance.repeats.join(' and ')} twice` : 'no repeats')

  async function copyLast(): Promise<void> {
    busy = true
    notice = ''
    try {
      // The plan before, night for night, onto this one's empty nights.
      if (!run || !older) return
      const copied = await copyWeek(older.start, run.start)
      await loadWeek(run.start, run.nights)
      notice = copied ? `Copied ${copied} night${copied === 1 ? '' : 's'} from the last plan.` : 'Nothing to copy: the last plan was empty, or these nights are planned.'
    } catch (e) {
      notice = e instanceof Error ? e.message : String(e)
    } finally {
      busy = false
    }
  }

  // Start a new plan on any night: from yesterday to two weeks ahead.
  let choosing = $state(false)
  const choices = $derived(weekDays(addDays(todayDay, -1), 16))
  const suggested = $derived(run ? addDays(run.end, 1) : todayDay)
  async function beginPlan(day: Day): Promise<void> {
    busy = true
    notice = ''
    try {
      await startPlan(day)
      choosing = false
      if (requested) location.hash = '#/week'
    } catch (e) {
      notice = e instanceof Error ? e.message : String(e)
    } finally {
      busy = false
    }
  }
  async function resize(by: number): Promise<void> {
    if (!run) return
    busy = true
    try {
      const p = await setPlanNights(run.id, run.nights + by)
      await loadWeek(p.start, p.nights)
    } catch (e) {
      notice = e instanceof Error ? e.message : String(e)
    } finally {
      busy = false
    }
  }

  /* ------------------------------------------------------------------ */
  /* Each night is a line you type on, like a note. Return: the next line. */
  /* ------------------------------------------------------------------ */

  const KIND_TEXT = { out: 'Out', leftovers: 'Leftovers', takeaway: 'Takeaway' } as const

  /** The meal a night is linked to, as words: "Fried rice (Prawn)", "Out". */
  function lineText(entry: PlanEntry | undefined): string {
    if (!entry) return ''
    if (entry.kind === 'out' || entry.kind === 'leftovers' || entry.kind === 'takeaway') return KIND_TEXT[entry.kind]
    const meal = meals.list.find((m) => m.id === entry.dishId)
    if (!meal) return entry.raw ?? ''
    return withOptions(meal.name, meal.options.filter((o) => entry.optionIds.includes(o.id)).map((o) => o.name))
  }

  /** What the line says: the words as typed when there are some, like a note. */
  const lineWords = (entry: PlanEntry | undefined): string => (entry ? (entry.raw ?? lineText(entry)) : '')
  const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

  function lineDetail(entry: PlanEntry | undefined): string {
    if (!entry) return ''
    return [entry.kind === 'freezer' ? 'From the freezer' : '', entry.note ?? ''].filter(Boolean).join(', ')
  }

  let drafts = $state<Record<Day, string>>({}) // lines typed but not yet saved
  let saving = $state<Record<Day, boolean>>({})
  let matching = $state<Record<Day, boolean>>({}) // the AI is looking for the meal
  let guesses = $state<Record<Day, { dishId: string; name: string }[]>>({}) // "did you mean" when it couldn't decide

  const lineInput = (day: Day) => document.querySelector<HTMLInputElement>(`.days li[data-date="${day}"] input`)

  function onLineKey(e: KeyboardEvent, day: Day): void {
    const el = e.currentTarget as HTMLInputElement
    if (e.key === 'Escape') {
      delete drafts[day]
      el.value = lineWords(entryFor(start, day))
      el.blur()
      return
    }
    if (e.key !== 'Enter') return
    e.preventDefault()
    // Straight on to the next line (in the keypress, so the keyboard stays up); leaving this one saves it.
    const next = days[days.indexOf(day) + 1]
    if (next) lineInput(next)?.focus()
    else el.blur()
  }

  /** Leaving a line saves the words at once; finding the meal happens behind, without holding you up. */
  async function commit(day: Day, value: string): Promise<void> {
    const text = value.trim()
    if (text === lineWords(entryFor(start, day))) {
      delete drafts[day]
      return
    }
    saving[day] = true
    notice = ''
    delete guesses[day]
    try {
      const { entry, pending } = await api.textNight(day, text)
      putNight(start, day, entry)
      delete drafts[day]
      if (pending) void matchInBackground(day)
    } catch (e) {
      notice = e instanceof Error ? e.message : String(e)
    } finally {
      saving[day] = false
    }
  }

  async function matchInBackground(day: Day): Promise<void> {
    matching[day] = true
    try {
      const r = await api.matchNight(day)
      if (r.entry) putNight(start, day, r.entry)
      else guesses[day] = r.candidates.filter((c) => c.confidence > 0).slice(0, 2)
    } catch {
      // Not matched is fine: the words are the plan.
    } finally {
      matching[day] = false
    }
  }

  /** "Did you mean Dirty cabbage?" / "Not this": point the words at a meal (or none). Picking one teaches it the words. */
  async function link(day: Day, dishId: string | null): Promise<void> {
    const words = entryFor(start, day)?.raw ?? ''
    saving[day] = true
    try {
      const { entry } = await api.linkNight(day, dishId)
      putNight(start, day, entry)
      delete guesses[day]
      if (dishId && words) {
        await api.addAlias(dishId, words).catch(() => undefined)
        void loadMeals(true)
      }
    } catch (e) {
      notice = e instanceof Error ? e.message : String(e)
    } finally {
      saving[day] = false
    }
  }

  async function addNew(day: Day): Promise<void> {
    const words = entryFor(start, day)?.raw?.trim()
    if (!words) return
    saving[day] = true
    try {
      const { meal } = await api.createMeal(words.replace(/^./, (c) => c.toUpperCase()))
      await loadMeals(true)
      putNight(start, day, (await api.linkNight(day, meal.id)).entry)
      delete guesses[day]
    } catch (e) {
      notice = e instanceof Error ? e.message : String(e)
    } finally {
      saving[day] = false
    }
  }

  /* ------------------------------------------------------------------ */
  /* Drag a night onto another: empty, it moves; planned, they swap.      */
  /* By the grip, or a press and hold on the day name.                    */
  /* ------------------------------------------------------------------ */

  let drag = $state<{ from: Day; title: string; x: number; y: number; width: number; left: number } | null>(null)
  let over = $state<Day | null>(null)
  let holdTimer = 0
  let pressAt: { x: number; y: number } | null = null
  let justDragged = false

  function begin(el: HTMLElement, pointerId: number, x: number, y: number, day: Day): void {
    const entry = entryFor(start, day)
    if (!entry) return
    const box = (el.closest('li') as HTMLElement).getBoundingClientRect()
    drag = { from: day, title: describe(entry, meals.list).title, x, y, width: box.width, left: box.left }
    over = day
    try {
      el.setPointerCapture(pointerId)
    } catch {
      // Capture is a nicety; window listeners still follow the pointer.
    }
    navigator.vibrate?.(12)
  }

  function onGripDown(e: PointerEvent, day: Day): void {
    e.preventDefault()
    e.stopPropagation()
    begin(e.currentTarget as HTMLElement, e.pointerId, e.clientX, e.clientY, day)
  }

  function onRowDown(e: PointerEvent, day: Day): void {
    if (!entryFor(start, day) || e.button > 0) return
    pressAt = { x: e.clientX, y: e.clientY }
    const el = e.currentTarget as HTMLElement
    const { pointerId, clientX, clientY } = e
    window.clearTimeout(holdTimer)
    holdTimer = window.setTimeout(() => {
      if (pressAt) begin(el, pointerId, clientX, clientY, day)
    }, 380)
  }

  function onRowMove(e: PointerEvent): void {
    if (pressAt && !drag && Math.hypot(e.clientX - pressAt.x, e.clientY - pressAt.y) > 8) cancelHold()
  }

  function cancelHold(): void {
    window.clearTimeout(holdTimer)
    pressAt = null
  }

  function dayAt(x: number, y: number): Day | null {
    const el = document.elementFromPoint(x, y)?.closest('[data-date]') as HTMLElement | null
    return (el?.dataset.date as Day | undefined) ?? null
  }

  $effect(() => {
    if (!drag) return
    const move = (e: PointerEvent): void => {
      if (!drag) return
      drag.x = e.clientX
      drag.y = e.clientY
      over = dayAt(e.clientX, e.clientY) ?? over
      if (e.clientY > window.innerHeight - 90) window.scrollBy(0, 14)
      else if (e.clientY < 70) window.scrollBy(0, -14)
    }
    const up = (): void => void drop()
    const cancel = (): void => end()
    const noScroll = (e: TouchEvent): void => e.preventDefault()
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    document.addEventListener('touchmove', noScroll, { passive: false })
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      document.removeEventListener('touchmove', noScroll)
    }
  })

  function end(): void {
    cancelHold()
    if (drag) justDragged = true
    drag = null
    over = null
    // A finger lifting after a drag can still produce a "tap" a moment later: ignore it.
    window.setTimeout(() => (justDragged = false), 450)
  }

  async function drop(): Promise<void> {
    const from = drag?.from
    const to = over
    const title = drag?.title ?? ''
    end()
    if (!from || !to || from === to) return
    const swapped = Boolean(entryFor(start, to))
    try {
      await moveNight(start, from, to)
      notice = swapped ? `Swapped ${weekdayName(from)} and ${weekdayName(to)}.` : `Moved ${title} to ${weekdayName(to)}.`
    } catch (e) {
      notice = e instanceof Error ? e.message : String(e)
    }
  }

  function openNight(day: Day): void {
    if (justDragged) return // the click that ends a drag isn't a tap
    open = day
  }
</script>

<section aria-labelledby="week-title">
  <header class="week-head">
    <div>
      <h1 id="week-title">{run ? (isCurrent ? 'The plan' : 'An earlier plan') : 'No plan yet'}</h1>
      {#if run}
        <p class="muted range">
          {rangeLabel(run.start, run.end)}, {run.nights} night{run.nights === 1 ? '' : 's'}{#if !isCurrent}. <a href="#/week">The current plan</a>{/if}
        </p>
      {/if}
    </div>
    {#if older || newer}
      <nav class="pager" aria-label="Plans">
        {#if older}<a class="btn btn-icon" href={`#/week/${older.start}`} aria-label="Earlier plan"><Chevron dir="left" /></a>{/if}
        {#if newer}<a class="btn btn-icon" href={`#/week/${newer.start}`} aria-label="Later plan"><Chevron /></a>{/if}
      </nav>
    {/if}
  </header>

  {#if others.length === 0}
    <p class="note">Planning just for you for now. <a href="#/settings">Link your partner</a> to share the plan.</p>
  {/if}
  {#if plan.error}<p class="error" role="alert">{plan.error}</p>{/if}

  {#if !run || choosing}
    <section class="starter" aria-labelledby="start-title">
      <h2 id="start-title">{run ? 'Start a new plan' : 'Start a plan'}: which night first?</h2>
      <div class="choices" role="group" aria-label="First night">
        {#each choices as d (d)}
          <button type="button" class={`choice day-${weekdayIndex(d)}`} class:suggested={d === suggested} disabled={busy} aria-label={`Start the plan on ${weekdayName(d)} ${shortDate(d)}`} onclick={() => void beginPlan(d)}>
            <span class="weekday">{weekdayName(d)}</span><span class="num">{d === todayDay ? 'Today' : shortDate(d)}</span>
          </button>
        {/each}
      </div>
      <p class="muted small">Seven nights to begin with; add or drop nights after. {#if run}This plan ends the night before.{/if}</p>
      {#if run}<button type="button" class="link" onclick={() => (choosing = false)}>Cancel</button>{/if}
    </section>
  {/if}

  {#if run}
  <ol class="days" class:dragging={Boolean(drag)} aria-label={`The plan, ${planned} of ${days.length} nights planned`}>
    {#each days as day (day)}
      {@const entry = entryFor(start, day)}
      {@const detail = lineDetail(entry)}
      {@const lunch = lunchOn(day)}
      <li
        class={`day day-${weekdayIndex(day)}`}
        data-date={day}
        class:today={day === todayDay}
        class:past={day < todayDay}
        class:filled={Boolean(entry)}
        class:quiet={entry && entry.kind !== 'dish' && entry.kind !== 'freezer'}
        class:source={drag?.from === day}
        class:target={drag && over === day && drag.from !== day}>
        <button
          type="button"
          class="date"
          aria-label={`${weekdayName(day)} ${shortDate(day)}: options, note, move`}
          onclick={() => openNight(day)}
          onpointerdown={(e) => onRowDown(e, day)}
          onpointermove={onRowMove}
          onpointerup={cancelHold}
          onpointerleave={cancelHold}
          oncontextmenu={(e) => entry && e.preventDefault()}>
          <span class="weekday">{weekdayName(day)}</span>
          <span class="num">{day === todayDay ? 'Today' : shortDate(day)}</span>
        </button>
        <span class="what">
          <input
            class="line"
            class:saving={saving[day]}
            value={drafts[day] ?? lineWords(entry)}
            oninput={(e) => (drafts[day] = e.currentTarget.value)}
            onkeydown={(e) => onLineKey(e, day)}
            onblur={(e) => void commit(day, e.currentTarget.value)}
            placeholder="Plan dinner"
            aria-label={`Dinner on ${weekdayName(day)}`}
            autocomplete="off"
            autocapitalize="sentences"
            enterkeyhint="next" />
          {#if entry?.kind === 'dish' && !entry.dishId}
            <!-- Just words so far. -->
            <span class="ask">
              {#if matching[day]}
                <span class="muted">Finding the meal…</span>
              {:else}
                {#each guesses[day] ?? [] as c (c.dishId)}
                  <button type="button" class="link" onclick={() => void link(day, c.dishId)}>{c.name}?</button>
                {/each}
                <button type="button" class="link" onclick={() => void addNew(day)}>Add as new meal</button>
              {/if}
            </span>
          {:else if entry?.dishId && entry.raw && norm(entry.raw) !== norm(lineText(entry))}
            <!-- Your words, matched to a meal. -->
            <span class="ask">
              <span class="matched">{lineText(entry)}</span>
              <button type="button" class="link quiet" onclick={() => void link(day, null)}>Not this</button>
              {#if detail}<span class="muted">{detail}</span>{/if}
            </span>
          {:else if detail}<span class="detail">{detail}</span>{/if}
          <button type="button" class="lunch-line" class:set={Boolean(lunch)} aria-label={`Lunch on ${weekdayName(day)}: ${lunch ? lunchText(lunch, flavours) : 'not planned'}`} onclick={() => (lunchFor = day)}>
            <span class="lunch-tag" aria-hidden="true">Lunch</span>
            <span class="lunch-what">{lunch ? lunchText(lunch, flavours, true) : 'Plan lunch'}</span>
          </button>
          {#if drag && over === day && drag.from !== day}
            <span class="drop-hint">{entry ? `Swap with ${weekdayName(drag.from)}` : 'Move here'}</span>
          {/if}
        </span>
        {#if entry}
          <button type="button" class="grip" aria-label={`Drag ${lineText(entry) || 'this night'} to another night`} onpointerdown={(e) => onGripDown(e, day)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="6" r="1.6" /><circle cx="15" cy="6" r="1.6" /><circle cx="9" cy="12" r="1.6" /><circle cx="15" cy="12" r="1.6" /><circle cx="9" cy="18" r="1.6" /><circle cx="15" cy="18" r="1.6" /></svg>
          </button>
        {/if}
      </li>
    {/each}
  </ol>

  {#if notice}<p class="notice muted" role="status">{notice}</p>{/if}
  <p class="plan-acts">
    <button type="button" class="link" disabled={busy || run.nights >= 28} onclick={() => void resize(1)}>One more night</button>
    <button type="button" class="link" disabled={busy || run.nights <= 1} onclick={() => void resize(-1)}>One night fewer</button>
    {#if !choosing}<button type="button" class="link strong" onclick={() => (choosing = true)}>Start a new plan</button>{/if}
  </p>
  <p class="balance muted">
    {#if planned}<span aria-label="Plan balance">{balance.veggie} veggie, {balance.fresh} new, {repeatsText}.</span>{/if}
    {#if older}<button type="button" class="link" disabled={busy} onclick={() => void copyLast()}>Copy last plan</button>{/if}
    <button type="button" class="link" onclick={() => (typing = true)}>Paste a plan</button>
  </p>

  {#if freeNights.length}
    <a class="ideas-link" href={isCurrent ? '#/ideas' : `#/ideas/${run.start}`}>{freeNights.length} free night{freeNights.length === 1 ? '' : 's'}: see ideas</a>
  {/if}

  <div class="more">
    <a class="btn shop-link" href={`#/shop/${run.start}`}>Shopping list</a>
    <a class="chicken-link" href="#/chicken">Chicken flavours</a>
    <a class="freezer-link" href="#/freezer">Freezer{frozenPortions ? `: ${frozenPortions} portion${frozenPortions === 1 ? '' : 's'}` : ''}</a>
    {#if review.pending > 0}
      <a class="review-link" href="#/review">Review last week ({review.pending})</a>
    {/if}
  </div>
  {/if}
</section>

{#if drag}
  <!-- The dinner being carried, under the finger. -->
  <div
    class={`ghost day-${weekdayIndex(drag.from)}`}
    style={`width: ${drag.width - 24}px; transform: translate(${drag.left + 12}px, ${drag.y - 84}px)`}
    aria-hidden="true">
    <span class="weekday">{weekdayName(drag.from)}</span>
    <span class="meal">{drag.title}</span>
  </div>
{/if}

{#if open}
  <NightSheet {start} date={open} entry={entryFor(start, open)} onclose={() => (open = null)} />
{/if}
{#if lunchFor}
  <LunchSheet date={lunchFor} leftoverFrom={leftoverFrom(lunchFor)} onclose={() => (lunchFor = null)} />
{/if}
{#if typing}
  <TypeWeekSheet start={start > todayDay ? start : todayDay} onclose={() => ((typing = false), run && void loadWeek(run.start, run.nights))} />
{/if}

<style>
  .week-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 0.75rem;
  }
  /* Nights gone by: still there to see and move, quieter. */
  .past .line,
  .past .weekday {
    opacity: 0.6;
  }
  .today .num {
    font-weight: 750;
  }
  .starter {
    display: grid;
    gap: 0.6rem;
    margin: 0 0 1rem;
    padding: 0.9rem 1rem;
    border-radius: var(--r-row);
    border: 1px solid var(--rule);
    background: var(--plate);
  }
  .starter h2 {
    font-size: var(--s1);
  }
  .choices {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.3rem;
  }
  .choice {
    display: grid;
    justify-items: center;
    gap: 0.1rem;
    padding: 0.45rem 0;
    border-radius: var(--r-row);
    border: 1px solid var(--rule-strong);
    border-top: 4px solid var(--day);
    background: transparent;
    color: var(--plum);
    font: inherit;
    cursor: pointer;
  }
  .choice.suggested {
    background: color-mix(in srgb, var(--day) var(--tint), var(--plate));
    border-color: var(--day);
  }
  .choice .weekday {
    font-size: var(--s0);
    color: var(--plum);
  }
  .plan-acts {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem 1rem;
    margin: 0.6rem 0 0;
    font-size: var(--s-1);
  }
  .link.strong {
    font-weight: 750;
  }
  .range {
    margin: 0.2rem 0 0;
  }
  .pager {
    display: flex;
    gap: 0.4rem;
  }
  .pager .btn {
    border-width: 1px;
    border-color: var(--rule-strong);
  }
  .note {
    margin: 0 0 0.75rem;
    color: var(--pepper);
  }
  .note a {
    font-weight: 650;
    color: var(--plum);
  }

  /* The week: one line per night, each in its day's produce colour. */
  .days {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.35rem;
  }
  .day {
    position: relative;
    display: grid;
    grid-template-columns: 6.6rem minmax(0, 1fr);
    align-items: center;
    min-height: 46px;
    padding-right: 2.75rem;
    border: 1.5px dashed var(--rule-strong);
    border-radius: var(--r-row);
    transition: background-color 0.35s ease;
  }
  .day.filled {
    border: 0;
    border-left: 6px solid var(--day);
    background: color-mix(in srgb, var(--day) var(--tint), var(--plate));
  }
  .day.quiet {
    background: var(--plate);
  }
  .day:focus-within {
    outline: 2.5px solid var(--day);
    outline-offset: 2px;
  }
  .source {
    opacity: 0.35;
  }
  .target {
    outline: 2.5px solid var(--day);
    outline-offset: 2px;
  }
  .date {
    align-self: stretch;
    display: flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0 0 0 0.75rem;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
  }
  .filled .date {
    padding-left: calc(0.75rem - 4.5px);
  }
  .weekday {
    font-size: var(--s1);
    font-weight: 760;
    font-stretch: 75%;
    letter-spacing: -0.01em;
    color: var(--pepper);
  }
  .filled .weekday,
  .today .weekday,
  .ghost .weekday {
    color: var(--plum);
  }
  .num {
    font-size: var(--s-1);
    color: var(--pepper);
  }
  .today .num {
    color: var(--plum);
    font-weight: 700;
  }
  .what {
    position: relative;
    display: grid;
    min-width: 0;
  }
  /* The line itself: reads as text, types as an input. */
  .line {
    width: 100%;
    min-width: 0;
    min-height: 44px;
    padding: 0 0.25rem;
    border: 0;
    background: transparent;
    color: var(--plum);
    font: inherit;
    font-size: 1.125rem; /* 18px: no zoom on focus on iOS */
    font-weight: 650;
    outline: none;
    text-overflow: ellipsis;
  }
  .line::placeholder {
    color: var(--rule-strong);
    font-weight: 450;
  }
  .quiet .line {
    color: var(--pepper);
    font-weight: 550;
  }
  .line.saving {
    opacity: 0.55;
  }
  /* My lunch for the day, a quiet second line under dinner. */
  .lunch-line {
    display: flex;
    align-items: baseline;
    gap: 0.45rem;
    min-width: 0;
    min-height: 32px;
    margin: -0.35rem 0 0.2rem;
    padding: 0.15rem 0.25rem;
    border: 0;
    background: none;
    color: var(--pepper);
    font: inherit;
    font-size: var(--s-1);
    text-align: left;
    cursor: pointer;
  }
  .lunch-tag {
    flex: none;
    font-size: 0.72rem;
    font-weight: 750;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .lunch-what {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    line-height: 1.3;
  }
  .lunch-line.set {
    color: var(--plum);
  }
  .lunch-line.set .lunch-what {
    font-weight: 600;
  }
  .lunch-line:not(.set) .lunch-what {
    font-style: italic;
  }
  .detail {
    margin: -0.55rem 0 0.35rem 0.25rem;
    font-size: var(--s-1);
    color: var(--pepper);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* Under a line we couldn't place: which meal is it? */
  .matched {
    color: var(--leek);
    font-weight: 650;
  }
  .link.quiet {
    color: var(--pepper);
    font-weight: 550;
  }
  .ask .link {
    text-align: left;
  }
  .ask {
    display: flex;
    flex-wrap: wrap;
    gap: 0.2rem 0.9rem;
    margin: -0.45rem 0 0.45rem 0.25rem;
    font-size: var(--s-1);
  }
  .drop-hint {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    padding-left: 0.25rem;
    background: var(--plate);
    font-weight: 700;
    color: var(--plum);
  }
  .grip {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    width: 2.75rem;
    display: grid;
    place-items: center;
    border: 0;
    background: transparent;
    color: var(--pepper);
    cursor: grab;
    touch-action: none;
  }
  .grip svg {
    width: 22px;
    height: 22px;
    fill: currentColor;
  }
  .dragging .grip {
    cursor: grabbing;
  }
  .ghost {
    position: fixed;
    z-index: 40;
    top: 0;
    left: 0;
    display: grid;
    grid-template-columns: 4rem minmax(0, 1fr);
    align-items: center;
    gap: 0.5rem;
    min-height: 52px;
    padding: 0.5rem 1rem 0.5rem 0.75rem;
    border-radius: var(--r-row);
    border-left: 6px solid var(--day);
    background: color-mix(in srgb, var(--day) 22%, var(--plate));
    box-shadow: 0 10px 28px color-mix(in srgb, var(--plum) 25%, transparent);
    pointer-events: none;
    rotate: -1.5deg;
  }
  .meal {
    font-size: var(--s1);
    font-weight: 650;
  }
  .notice {
    margin: 0.5rem 0 0;
    font-size: var(--s-1);
    font-weight: 600;
  }
  .balance {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.35rem 0.9rem;
    margin: 0.5rem 0 0;
    font-size: var(--s-1);
    font-weight: 600;
  }
  .link {
    border: 0;
    background: none;
    padding: 0;
    color: var(--plum);
    font: inherit;
    font-weight: 650;
    text-decoration: underline;
    cursor: pointer;
  }
  .ideas-link {
    display: inline-block;
    margin-top: 1rem;
    color: var(--plum);
    font-weight: 700;
  }
  .more {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem 1.25rem;
    margin-top: 1.5rem;
  }
  .freezer-link,
  .chicken-link,
  .review-link {
    color: var(--pepper);
    font-weight: 650;
  }
</style>
