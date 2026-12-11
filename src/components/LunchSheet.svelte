<script lang="ts">
  /**
   * One day's lunch, from the Week view: chicken and rice in a flavour with a
   * side (the usual), leftovers (a label; the night before's dinner offered as
   * the note), or something else in our words. Every tap saves.
   */
  import Sheet from './Sheet.svelte'
  import { api } from '../lib/api'
  import { chicken, loadChicken, lunchOn, putFlavour, putLunch } from '../lib/chicken.svelte'
  import { shortDate, today, weekdayIndex, weekdayName } from '../lib/dates'
  import type { Day, Flavour, LunchKind } from '../lib/types'

  let { date, leftoverFrom = null, onclose }: { date: Day; leftoverFrom?: string | null; onclose: () => void } = $props()

  const lunch = $derived(lunchOn(date))
  const flavours = $derived(chicken.data?.flavours ?? [])
  // Which part is showing: what's saved, else chicken (most lunches are).
  let shown = $state<LunchKind | null>(null)
  const kind = $derived<LunchKind>(shown ?? lunch?.kind ?? 'chicken')
  const flavour = $derived(lunch?.kind === 'chicken' ? flavours.find((f) => f.id === lunch.flavourId) : undefined)

  let sideText = $state('')
  let leftoverText = $state('')
  let otherText = $state('')
  let error = $state('')
  let gettingSides = $state(false)

  // Start the typing boxes from what's saved.
  $effect.pre(() => {
    if (lunch?.kind === 'leftovers' && !leftoverText) leftoverText = lunch.note ?? ''
    if (lunch?.kind === 'other' && !otherText) otherText = lunch.note ?? ''
  })

  async function run(task: () => Promise<unknown>): Promise<void> {
    error = ''
    try {
      await task()
    } catch (e) {
      error = e instanceof Error ? e.message : String(e)
    }
  }

  const save = (body: Parameters<typeof api.setLunch>[1]) =>
    run(async () => {
      putLunch((await api.setLunch(date, body)).lunch, date)
    })

  /** A flavour with no sides yet: AI's ideas, the first time only (the server saves them). */
  async function ensureSides(f: Flavour): Promise<void> {
    if (f.sides.length || gettingSides) return
    gettingSides = true
    try {
      const r = await api.suggestSides(f.id, false, today())
      putFlavour(r.flavour)
      // Nothing picked yet: take the first idea, as a flavour with sides would.
      const l = lunchOn(date)
      if (l?.kind === 'chicken' && l.flavourId === f.id && !l.side && r.flavour.sides[0]) await save({ kind: 'chicken', flavourId: f.id, side: r.flavour.sides[0].name })
    } catch {
      // No AI right now: type a side instead.
    } finally {
      gettingSides = false
    }
  }

  async function pickFlavour(f: Flavour): Promise<void> {
    // Same flavour again keeps its side; a new one starts with its first side.
    const side = lunch?.kind === 'chicken' && lunch.flavourId === f.id ? lunch.side : (f.sides[0]?.name ?? null)
    await save({ kind: 'chicken', flavourId: f.id, side })
    void ensureSides(f)
  }

  async function pickSide(side: string): Promise<void> {
    if (!flavour) return
    await save({ kind: 'chicken', flavourId: flavour.id, side })
    sideText = ''
    if (!flavour.sides.some((s) => s.name.toLowerCase() === side.trim().toLowerCase())) await loadChicken({ from: chicken.data!.from, to: chicken.data!.to }) // a typed side joins the flavour's sides
  }

  async function chooseKind(k: LunchKind): Promise<void> {
    shown = k
    // Leftovers needs no words: saved on the tap (a note can follow).
    if (k === 'leftovers' && lunch?.kind !== 'leftovers') await save({ kind: 'leftovers', note: leftoverText.trim() || null })
  }

  const saveLeftovers = (note: string) => save({ kind: 'leftovers', note: note.trim() || null })

  async function saveOther(): Promise<void> {
    if (!otherText.trim()) return
    await save({ kind: 'other', note: otherText })
    if (!error) onclose()
  }

  const clear = () =>
    run(async () => {
      await api.clearLunch(date)
      putLunch(null, date)
      onclose()
    })
</script>

<Sheet title={`Lunch, ${weekdayName(date)} ${shortDate(date)}`} day={weekdayIndex(date)} {onclose}>
  <div class="kinds" role="group" aria-label="Kind of lunch">
    <button type="button" class="kind" aria-pressed={kind === 'chicken'} onclick={() => void chooseKind('chicken')}>Chicken &amp; rice</button>
    <button type="button" class="kind" aria-pressed={kind === 'leftovers'} onclick={() => void chooseKind('leftovers')}>Leftovers</button>
    <button type="button" class="kind" aria-pressed={kind === 'other'} onclick={() => void chooseKind('other')}>Something else</button>
  </div>

  {#if kind === 'chicken'}
    {#if flavours.length}
      <p class="label">Flavour</p>
      <div class="chips" role="group" aria-label="Flavour">
        {#each flavours as f (f.id)}
          <button type="button" class="chip" aria-pressed={lunch?.kind === 'chicken' && lunch.flavourId === f.id} onclick={() => void run(() => pickFlavour(f))}>
            {f.name}{f.status === 'try' ? ' (new)' : ''}
          </button>
        {/each}
      </div>
    {:else}
      <p class="muted small">No flavours yet. <a href="#/chicken" onclick={onclose}>Add your flavours</a> first.</p>
    {/if}

    {#if flavour}
      <p class="label">With rice and</p>
      {#if gettingSides}
        <p class="muted small" role="status">Getting side ideas…</p>
      {:else if flavour.sides.length}
        <div class="chips" role="group" aria-label="Side">
          {#each flavour.sides as s (s.name)}
            <button type="button" class="chip side" aria-pressed={lunch?.side?.toLowerCase() === s.name.toLowerCase()} onclick={() => void pickSide(s.name)}>{s.name}</button>
          {/each}
        </div>
      {/if}
      <form class="add" onsubmit={(e) => { e.preventDefault(); if (sideText.trim()) void pickSide(sideText) }}>
        <label class="visually-hidden" for="lunch-side">Another side</label>
        <input id="lunch-side" placeholder="Another side, e.g. charred broccolini" autocomplete="off" bind:value={sideText} />
        <button class="btn" type="submit" disabled={!sideText.trim()}>Use</button>
      </form>
    {/if}
  {:else if kind === 'leftovers'}
    {#if leftoverFrom && lunch?.note !== leftoverFrom}
      <div class="chips" role="group" aria-label="Which leftovers">
        <button type="button" class="chip" onclick={() => void ((leftoverText = leftoverFrom!), saveLeftovers(leftoverFrom!))}>{leftoverFrom}</button>
      </div>
    {/if}
    <form class="add" onsubmit={(e) => { e.preventDefault(); void saveLeftovers(leftoverText) }}>
      <label class="visually-hidden" for="lunch-leftovers">Which leftovers (optional)</label>
      <input id="lunch-leftovers" placeholder="Which, if you like: Thursday's curry" autocomplete="off" bind:value={leftoverText} />
      <button class="btn" type="submit" disabled={leftoverText.trim() === (lunch?.note ?? '')}>Save</button>
    </form>
  {:else}
    <form class="add" onsubmit={(e) => { e.preventDefault(); void saveOther() }}>
      <label class="visually-hidden" for="lunch-other">What's for lunch</label>
      <input id="lunch-other" placeholder="e.g. toasties, pumpkin soup" autocomplete="off" bind:value={otherText} />
      <button class="btn btn-primary" type="submit" disabled={!otherText.trim()}>Save</button>
    </form>
  {/if}

  {#if error}<p class="error" role="alert">{error}</p>{/if}

  <div class="acts">
    {#if lunch}<button type="button" class="link quiet" onclick={() => void clear()}>Clear lunch</button>{/if}
    <button type="button" class="btn btn-primary" onclick={onclose}>Done</button>
  </div>
</Sheet>

<style>
  .kinds {
    display: flex;
    gap: 0.4rem;
    margin-bottom: 0.85rem;
  }
  .kind {
    flex: 1;
    min-height: 44px;
    padding: 0 0.4rem;
    border-radius: var(--r-row);
    border: 1px solid var(--rule-strong);
    background: transparent;
    color: var(--plum);
    font: inherit;
    font-weight: 650;
    line-height: 1.15;
    cursor: pointer;
  }
  .kind[aria-pressed='true'] {
    background: var(--plum);
    border-color: var(--plum);
    color: var(--on-accent);
  }
  .label {
    margin: 0.6rem 0 0.35rem;
    font-weight: 700;
  }
  .small {
    font-size: var(--s-1);
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    margin-bottom: 0.5rem;
  }
  .chip {
    min-height: 38px;
    padding: 0 0.85rem;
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
    gap: 0.4rem;
    margin-top: 0.25rem;
  }
  .add input {
    flex: 1;
    min-width: 0;
    min-height: 44px;
    padding: 0 0.75rem;
    border-radius: var(--r-row);
    border: 1px solid var(--rule-strong);
    background: var(--plate);
    color: var(--plum);
    font: inherit;
    font-size: 1rem;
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
  .acts {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 1rem;
    margin-top: 1.1rem;
  }
</style>
