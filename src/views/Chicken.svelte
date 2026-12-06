<script lang="ts">
  /**
   * The chicken portal: office lunches (chicken and rice in a flavour, plus a
   * side) and the flavours we make or want to try, each with its own page to
   * experiment on.
   */
  import { api } from '../lib/api'
  import { chicken, loadChicken, lunchRange, lunchText, putFlavour, putLunch } from '../lib/chicken.svelte'
  import { rangeLabel, shortDate, today, WEEKDAY_NAMES, weekdayIndex, weekdayName } from '../lib/dates'
  import type { Day, Flavour, FlavourStatus, Lunch } from '../lib/types'

  $effect(() => {
    void loadChicken()
  })

  const todayDay = today()
  const data = $derived(chicken.data)
  const flavours = $derived(data?.flavours ?? [])
  const officeDays = $derived(data?.officeDays ?? [])
  // Every office day in the range (and any other day that already has a lunch).
  const days = $derived.by(() => {
    if (!data) return [] as Day[]
    const out: Day[] = []
    for (let d = data.from; d <= data.to; d = nextDay(d)) {
      if (officeDays.includes(weekdayIndex(d)) || data.lunches.some((l) => l.date === d)) out.push(d)
    }
    return out
  })
  const lunchOn = (d: Day): Lunch | undefined => data?.lunches.find((l) => l.date === d)
  const empty = $derived(days.filter((d) => !lunchOn(d)))
  const have = $derived(flavours.filter((f) => f.status === 'have'))
  const toTry = $derived(flavours.filter((f) => f.status === 'try'))

  function nextDay(d: Day): Day {
    const t = new Date(`${d}T00:00:00`)
    t.setDate(t.getDate() + 1)
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
  }

  let open = $state<Day | null>(null) // the lunch being changed
  let sideText = $state('')
  let otherText = $state('')
  let error = $state('')
  let notice = $state('')
  let gettingSides = $state<string | null>(null)
  let newFlavours = $state('')
  let newStatus = $state<FlavourStatus>('have')

  async function run(task: () => Promise<unknown>): Promise<void> {
    error = ''
    notice = ''
    try {
      await task()
    } catch (e) {
      error = e instanceof Error ? e.message : String(e)
    }
  }

  function toggle(d: Day): void {
    open = open === d ? null : d
    sideText = ''
    const l = open ? lunchOn(open) : undefined
    otherText = l?.kind === 'other' ? (l.note ?? '') : ''
    if (l?.flavourId) void ensureSides(l.flavourId)
  }

  // Answer the tap at once, so quick taps on two days both count; save in order.
  let saving: Promise<unknown> = Promise.resolve()
  const toggleOffice = (i: number) => {
    if (!chicken.data) return
    const next = officeDays.includes(i) ? officeDays.filter((x) => x !== i) : [...officeDays, i].sort()
    chicken.data.officeDays = next
    saving = saving.then(() => run(() => api.setOfficeDays(next)))
  }

  /** A flavour with no sides yet: AI's ideas, the first time only (the server saves them). */
  async function ensureSides(id: string): Promise<void> {
    const f = flavours.find((x) => x.id === id)
    if (!f || f.sides.length || gettingSides) return
    gettingSides = id
    try {
      const r = await api.suggestSides(id, false, todayDay)
      putFlavour(r.flavour)
    } catch {
      // No AI right now: type a side instead.
    } finally {
      gettingSides = null
    }
  }

  const pickFlavour = (d: Day, f: Flavour) =>
    run(async () => {
      const l = lunchOn(d)
      // Same flavour again keeps its side; a new one starts with that flavour's first side.
      const side = l?.flavourId === f.id ? l.side : (f.sides[0]?.name ?? null)
      putLunch((await api.setLunch(d, { kind: 'chicken', flavourId: f.id, side })).lunch, d)
      void ensureSides(f.id)
    })

  const pickSide = (d: Day, side: string) =>
    run(async () => {
      const l = lunchOn(d)
      putLunch((await api.setLunch(d, { kind: 'chicken', flavourId: l?.flavourId ?? null, side })).lunch, d)
      sideText = ''
      await loadChicken() // a typed side joins the flavour's sides
    })

  const setOther = (d: Day) =>
    run(async () => {
      if (!otherText.trim()) return
      putLunch((await api.setLunch(d, { kind: 'other', note: otherText })).lunch, d)
      open = null
    })

  const clear = (d: Day) =>
    run(async () => {
      await api.clearLunch(d)
      putLunch(null, d)
      open = null
    })

  const suggest = () =>
    run(async () => {
      chicken.busy = true
      try {
        const { from, to } = await lunchRange()
        const r = await api.suggestLunches(from, to, todayDay)
        chicken.data = { from: r.from, to: r.to, officeDays: r.officeDays, flavours: r.flavours, lunches: r.lunches }
        notice = r.filled ? `Planned ${r.filled} lunch${r.filled === 1 ? '' : 'es'}. Tap one to change it.` : 'Nothing to fill.'
      } finally {
        chicken.busy = false
      }
    })

  const addFlavours = () =>
    run(async () => {
      if (!newFlavours.trim()) return
      const { ids } = await api.addFlavours(newFlavours, newStatus)
      newFlavours = ''
      await loadChicken()
      notice = `Added ${ids.length} flavour${ids.length === 1 ? '' : 's'}.`
    })

  function facts(f: Flavour): string {
    const bits: string[] = []
    if (f.made) bits.push(`had ${f.made === 1 ? 'once' : `${f.made} times`}, last ${weekdayName(f.lastDate!)} ${shortDate(f.lastDate!)}`)
    else if (f.status === 'have') bits.push('not had yet')
    if (f.nextDate) bits.push(`next ${weekdayName(f.nextDate)}`)
    return bits.join(', ')
  }
</script>

{#snippet stars(n: number | null)}
  {#if n}<span class="stars" aria-label={`${n} stars`}>{'★'.repeat(n)}<span class="off">{'★'.repeat(5 - n)}</span></span>{/if}
{/snippet}

{#snippet flavourRow(f: Flavour)}
  <li>
    <a class="flavour" href={`#/chicken/${encodeURIComponent(f.id)}`}>
      <span class="fname">{f.name}</span>
      {@render stars(f.stars)}
      <span class="facts muted">{facts(f)}{f.sides.length ? `${facts(f) ? '. ' : ''}${f.sides.length} side${f.sides.length === 1 ? '' : 's'}` : ''}</span>
    </a>
  </li>
{/snippet}

<h1>Chicken</h1>
<p class="muted intro">Office lunches, and the flavours to experiment with.</p>

{#if chicken.error}<p class="error" role="alert">{chicken.error}</p>{/if}

{#if !data}
  <p class="muted">Loading…</p>
{:else}
  <section aria-labelledby="lunch-title">
    <h2 id="lunch-title">Lunches</h2>
    <p class="muted small">{rangeLabel(data.from, data.to)}. Office days:</p>
    <div class="office" role="group" aria-label="Office days">
      {#each WEEKDAY_NAMES as name, i (name)}
        <button type="button" class={`pill day-${i}`} aria-pressed={officeDays.includes(i)} onclick={() => void toggleOffice(i)}>{name.slice(0, 3)}</button>
      {/each}
    </div>

    {#if !officeDays.length}
      <p class="muted">Pick the days you take lunch in, and they'll show here.</p>
    {:else}
      <ol class="lunches">
        {#each days as d (d)}
          {@const l = lunchOn(d)}
          <li class={`lunch day-${weekdayIndex(d)}`} class:planned={l} class:past={d < todayDay}>
            <button type="button" class="lunch-head" aria-expanded={open === d} onclick={() => toggle(d)}>
              <span class="when">{weekdayName(d)} {shortDate(d)}</span>
              <span class="what">{l ? lunchText(l, flavours) : 'Plan lunch'}</span>
            </button>
            {#if open === d}
              <div class="edit">
                {#if flavours.length}
                  <div class="chips" role="group" aria-label="Flavour">
                    {#each flavours as f (f.id)}
                      <button type="button" class="chip" aria-pressed={l?.kind === 'chicken' && l.flavourId === f.id} onclick={() => void pickFlavour(d, f)}>
                        {f.name}{f.status === 'try' ? ' (new)' : ''}
                      </button>
                    {/each}
                  </div>
                {:else}
                  <p class="muted small">Add some flavours below first.</p>
                {/if}
                {#if l?.kind === 'chicken' && l.flavourId}
                  {@const f = flavours.find((x) => x.id === l.flavourId)}
                  <p class="label">With rice and</p>
                  {#if gettingSides === l.flavourId}
                    <p class="muted small" role="status">Getting side ideas…</p>
                  {:else if f?.sides.length}
                    <div class="chips" role="group" aria-label="Side">
                      {#each f.sides as s (s.name)}
                        <button type="button" class="chip side" aria-pressed={l.side?.toLowerCase() === s.name.toLowerCase()} onclick={() => void pickSide(d, s.name)}>{s.name}</button>
                      {/each}
                    </div>
                  {/if}
                  <form class="add" onsubmit={(e) => { e.preventDefault(); if (sideText.trim()) void pickSide(d, sideText) }}>
                    <label class="visually-hidden" for={`side-${d}`}>Another side</label>
                    <input id={`side-${d}`} placeholder="Another side, e.g. charred broccolini" autocomplete="off" bind:value={sideText} />
                    <button class="btn" type="submit" disabled={!sideText.trim()}>Use</button>
                  </form>
                {/if}
                <form class="add" onsubmit={(e) => { e.preventDefault(); void setOther(d) }}>
                  <label class="visually-hidden" for={`other-${d}`}>Something else</label>
                  <input id={`other-${d}`} placeholder="Or something else, e.g. leftover dahl" autocomplete="off" bind:value={otherText} />
                  <button class="btn" type="submit" disabled={!otherText.trim()}>Save</button>
                </form>
                <div class="edit-acts">
                  {#if l}<button type="button" class="link quiet" onclick={() => void clear(d)}>Clear</button>{/if}
                  <button type="button" class="link" onclick={() => (open = null)}>Done</button>
                </div>
              </div>
            {/if}
          </li>
        {/each}
      </ol>
      {#if empty.length && flavours.length}
        <button type="button" class="btn btn-primary" disabled={chicken.busy} onclick={() => void suggest()}>
          {chicken.busy ? 'Planning…' : `Suggest ${empty.length} lunch${empty.length === 1 ? '' : 'es'}`}
        </button>
      {/if}
    {/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {#if notice}<p class="muted small" role="status">{notice}</p>{/if}
  </section>

  <section aria-labelledby="flavours-title">
    <h2 id="flavours-title">Flavours</h2>
    {#if have.length}
      <h3>We make</h3>
      <ul class="flavours">{#each have as f (f.id)}{@render flavourRow(f)}{/each}</ul>
    {/if}
    {#if toTry.length}
      <h3>Want to try</h3>
      <ul class="flavours">{#each toTry as f (f.id)}{@render flavourRow(f)}{/each}</ul>
    {/if}
    {#if !flavours.length}<p class="muted">No flavours yet. Paste your list below, one per line.</p>{/if}

    <form class="new-flavours" onsubmit={(e) => { e.preventDefault(); void addFlavours() }}>
      <label class="visually-hidden" for="new-flavours">Add flavours, one per line</label>
      <textarea id="new-flavours" rows="3" placeholder="Add flavours, one per line: Harissa, Bulgogi…" bind:value={newFlavours}></textarea>
      <div class="row">
        <div class="seg" role="group" aria-label="Add as">
          <button type="button" aria-pressed={newStatus === 'have'} onclick={() => (newStatus = 'have')}>We make it</button>
          <button type="button" aria-pressed={newStatus === 'try'} onclick={() => (newStatus = 'try')}>Want to try</button>
        </div>
        <button class="btn btn-primary" type="submit" disabled={!newFlavours.trim()}>Add</button>
      </div>
    </form>
  </section>
{/if}

<style>
  h1 {
    margin-bottom: 0.25rem;
  }
  .intro {
    margin: 0 0 1.25rem;
  }
  section {
    margin-bottom: 2rem;
  }
  h2 {
    font-size: var(--s2);
    margin-bottom: 0.25rem;
  }
  h3 {
    font-size: var(--s0);
    margin: 0.75rem 0 0.35rem;
    color: var(--pepper);
  }
  .small {
    font-size: var(--s-1);
    margin: 0 0 0.4rem;
  }
  .office {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
    margin-bottom: 0.9rem;
  }
  .pill {
    min-height: 36px;
    min-width: 46px;
    padding: 0 0.6rem;
    border-radius: 999px;
    border: 1px solid var(--rule-strong);
    background: transparent;
    color: var(--pepper);
    font: inherit;
    font-weight: 650;
    cursor: pointer;
  }
  .pill[aria-pressed='true'] {
    border-color: var(--day);
    background: color-mix(in srgb, var(--day) var(--tint), var(--plate));
    color: var(--plum);
    box-shadow: inset 3px 0 0 var(--day);
  }
  .lunches {
    list-style: none;
    margin: 0 0 0.85rem;
    padding: 0;
    display: grid;
    gap: 0.35rem;
  }
  .lunch {
    border-radius: var(--r-row);
    border-left: 6px solid var(--day);
    background: var(--plate);
  }
  .lunch:not(.planned) {
    border-left: 2px dashed var(--rule-strong);
    background: transparent;
  }
  .lunch.past {
    opacity: 0.6;
  }
  .lunch-head {
    display: grid;
    width: 100%;
    gap: 0.05rem;
    padding: 0.6rem 0.8rem;
    border: 0;
    background: none;
    color: var(--plum);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .when {
    font-weight: 760;
    font-stretch: 75%;
  }
  .what {
    font-weight: 600;
  }
  .lunch:not(.planned) .what {
    color: var(--pepper);
    font-weight: 500;
  }
  .edit {
    display: grid;
    gap: 0.55rem;
    padding: 0 0.8rem 0.8rem;
  }
  .label {
    margin: 0.2rem 0 0;
    font-weight: 700;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .chip {
    min-height: 36px;
    padding: 0 0.8rem;
    border-radius: 999px;
    border: 1px solid var(--rule-strong);
    background: var(--plate);
    color: var(--plum);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  .chip[aria-pressed='true'] {
    background: var(--plum);
    border-color: var(--plum);
    color: var(--on-accent);
  }
  .chip.side[aria-pressed='true'] {
    background: var(--leek-soft);
    border-color: var(--leek);
    color: var(--leek);
  }
  .add {
    display: flex;
    gap: 0.5rem;
  }
  .add input {
    flex: 1;
    min-width: 0;
    min-height: 44px;
    padding: 0 0.8rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--rule-strong);
    background: var(--enamel);
    color: var(--plum);
    font: inherit;
    font-size: 1rem;
  }
  .edit-acts {
    display: flex;
    justify-content: flex-end;
    gap: 1.2rem;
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
  .link.quiet {
    color: var(--pepper);
    font-weight: 550;
  }
  .flavours {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .flavour {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.1rem 0.6rem;
    padding: 0.6rem 0.2rem;
    border-bottom: 1px solid var(--rule);
    color: var(--plum);
    text-decoration: none;
  }
  .fname {
    font-weight: 700;
    font-size: 1.0625rem;
  }
  .facts {
    flex-basis: 100%;
    font-size: var(--s-1);
  }
  .stars {
    color: var(--honey);
    letter-spacing: 1px;
    font-size: var(--s-1);
  }
  .stars .off {
    color: var(--rule);
  }
  .new-flavours {
    display: grid;
    gap: 0.5rem;
    margin-top: 1rem;
  }
  .new-flavours textarea {
    width: 100%;
    padding: 0.6rem 0.8rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--rule-strong);
    background: var(--plate);
    color: var(--plum);
    font: inherit;
    font-size: 1rem;
    resize: vertical;
  }
  .row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
  }
  .seg {
    display: inline-flex;
    padding: 3px;
    border-radius: 999px;
    background: var(--surface-sunken);
  }
  .seg button {
    min-height: 34px;
    padding: 0 0.75rem;
    border: 0;
    border-radius: 999px;
    background: none;
    color: var(--pepper);
    font: inherit;
    font-size: var(--s-1);
    font-weight: 650;
    cursor: pointer;
  }
  .seg button[aria-pressed='true'] {
    background: var(--plate);
    color: var(--plum);
  }
</style>
