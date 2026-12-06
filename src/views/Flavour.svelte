<script lang="ts">
  /**
   * One flavour, to experiment on: its sides (AI's first ideas, then ours),
   * a log of what we tried and how it went, how good it is, and every lunch
   * it's been.
   */
  import { api } from '../lib/api'
  import { putFlavour } from '../lib/chicken.svelte'
  import { shortDate, today, weekdayName } from '../lib/dates'
  import { app } from '../lib/state.svelte'
  import type { FlavourDetail, Side } from '../lib/types'

  let { id }: { id: string } = $props()

  const todayDay = today()
  let flavour = $state<FlavourDetail | null>(null)
  let loadError = $state('')
  let error = $state('')
  let notice = $state('')
  let name = $state('')
  let newSide = $state('')
  let note = $state('')
  let asking = $state(false)

  $effect(() => {
    const want = id
    flavour = null
    loadError = ''
    api
      .flavour(want, todayDay)
      .then((r) => {
        if (want !== id) return
        show(r.flavour)
        // Never had any sides: AI's first ideas (saved on the server).
        if (!r.flavour.sides.length) void moreSides(false)
      })
      .catch((e) => (loadError = e instanceof Error ? e.message : String(e)))
  })

  function show(f: FlavourDetail): void {
    flavour = f
    name = f.name
    putFlavour(f)
  }

  async function run(task: () => Promise<unknown>): Promise<void> {
    error = ''
    notice = ''
    try {
      await task()
    } catch (e) {
      error = e instanceof Error ? e.message : String(e)
    }
  }

  const save = (patch: Parameters<typeof api.updateFlavour>[1]) => run(async () => show((await api.updateFlavour(id, patch, todayDay)).flavour))

  async function moreSides(more: boolean): Promise<void> {
    asking = true
    await run(async () => {
      const r = await api.suggestSides(id, more, todayDay)
      show(r.flavour)
      if (r.error) error = r.error
      else if (more) notice = r.added ? `${r.added} more idea${r.added === 1 ? '' : 's'}.` : 'No new ideas this time.'
    })
    asking = false
  }

  const sides = $derived(flavour?.sides ?? [])
  const removeSide = (s: Side) => save({ sides: sides.filter((x) => x.name !== s.name) })
  const keepSide = (s: Side) => save({ sides: sides.map((x) => (x.name === s.name ? { ...x, ai: false } : x)) })
  const addSide = () =>
    run(async () => {
      if (!newSide.trim()) return
      show((await api.updateFlavour(id, { sides: [...sides, { name: newSide, ai: false }] }, todayDay)).flavour)
      newSide = ''
    })

  const rename = () => {
    if (flavour && name.trim() && name.trim() !== flavour.name) void save({ name })
  }

  const addNote = () =>
    run(async () => {
      if (!note.trim()) return
      show((await api.addFlavourNote(id, note, todayDay)).flavour)
      note = ''
    })
  const removeNote = (noteId: string) =>
    run(async () => {
      await api.removeFlavourNote(noteId)
      if (flavour) flavour.notes = flavour.notes.filter((n) => n.id !== noteId)
    })

  const archive = () =>
    run(async () => {
      await api.updateFlavour(id, { archived: true }, todayDay)
      if (flavour) putFlavour({ ...flavour, archived: true })
      window.location.hash = '#/chicken'
    })

  const who = (userId: string | null) => {
    const m = app.household?.members.find((x) => x.id === userId)
    return m && (app.household?.members.length ?? 0) > 1 ? (m.me ? 'You' : m.name) : ''
  }
  const when = (iso: string) => {
    const d = iso.slice(0, 10)
    return `${weekdayName(d).slice(0, 3)} ${shortDate(d)}`
  }
</script>

<p class="back"><a href="#/chicken">Chicken</a></p>

{#if loadError}
  <p class="error" role="alert">{loadError}</p>
{:else if !flavour}
  <p class="muted">Loading…</p>
{:else}
  <label class="visually-hidden" for="flavour-name">Name</label>
  <input
    id="flavour-name"
    class="title"
    bind:value={name}
    onblur={rename}
    onkeydown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
    autocomplete="off" />
  <p class="muted facts">
    {#if flavour.made}Had {flavour.made === 1 ? 'once' : `${flavour.made} times`}, last {weekdayName(flavour.lastDate!)} {shortDate(flavour.lastDate!)}.{:else}Not had yet.{/if}
    {#if flavour.nextDate}Next on {weekdayName(flavour.nextDate)} {shortDate(flavour.nextDate)}.{/if}
  </p>

  <div class="controls">
    <div class="seg" role="group" aria-label="Status">
      <button type="button" aria-pressed={flavour.status === 'have'} onclick={() => void save({ status: 'have' })}>We make it</button>
      <button type="button" aria-pressed={flavour.status === 'try'} onclick={() => void save({ status: 'try' })}>Want to try</button>
    </div>
    <div class="rate" role="group" aria-label="How good">
      {#each [1, 2, 3, 4, 5] as n (n)}
        <button
          type="button"
          class:on={(flavour.stars ?? 0) >= n}
          aria-label={`${n} star${n === 1 ? '' : 's'}`}
          aria-pressed={flavour.stars === n}
          onclick={() => void save({ stars: flavour?.stars === n ? null : n })}>★</button>
      {/each}
    </div>
  </div>

  <section aria-labelledby="sides-title">
    <h2 id="sides-title">Sides</h2>
    <p class="muted small">Salads or any veg that suits it. The lunch planner picks from these.</p>
    {#if asking && !sides.length}
      <p class="muted" role="status">Getting side ideas…</p>
    {/if}
    <ul class="sides">
      {#each sides as s (s.name)}
        <li class:ai={s.ai}>
          <span class="sname">{s.name}</span>
          {#if s.ai}<button type="button" class="link quiet" onclick={() => void keepSide(s)} aria-label={`Keep ${s.name}`}>Keep</button>{/if}
          <button type="button" class="x" aria-label={`Remove ${s.name}`} onclick={() => void removeSide(s)}>×</button>
        </li>
      {/each}
    </ul>
    {#if sides.some((s) => s.ai)}<p class="muted small">Faded ones are AI ideas. Keep the good ones, remove the rest.</p>{/if}
    <form class="add" onsubmit={(e) => { e.preventDefault(); void addSide() }}>
      <label class="visually-hidden" for="new-side">Add a side</label>
      <input id="new-side" placeholder="Add a side" autocomplete="off" bind:value={newSide} />
      <button class="btn" type="submit" disabled={!newSide.trim()}>Add</button>
    </form>
    <button type="button" class="link" disabled={asking} onclick={() => void moreSides(true)}>{asking ? 'Thinking…' : 'More ideas'}</button>
  </section>

  <section aria-labelledby="notes-title">
    <h2 id="notes-title">Experiments</h2>
    <form class="note-form" onsubmit={(e) => { e.preventDefault(); void addNote() }}>
      <label class="visually-hidden" for="new-note">What you tried, how it went</label>
      <textarea id="new-note" rows="2" placeholder="What you tried and how it went: marinade, timings, what to change" bind:value={note}></textarea>
      <button class="btn btn-primary" type="submit" disabled={!note.trim()}>Save note</button>
    </form>
    {#if flavour.notes.length}
      <ul class="notes">
        {#each flavour.notes as n (n.id)}
          <li>
            <p class="nbody">{n.body}</p>
            <p class="nmeta muted">{when(n.createdAt)}{who(n.createdBy) ? `, ${who(n.createdBy)}` : ''} <button type="button" class="link quiet" onclick={() => void removeNote(n.id)}>Delete</button></p>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="muted small">Nothing logged yet.</p>
    {/if}
  </section>

  {#if flavour.lunches.length}
    <section aria-labelledby="had-title">
      <h2 id="had-title">Lunches</h2>
      <ul class="had">
        {#each flavour.lunches as l (l.date + l.userId)}
          <li><span class="when">{weekdayName(l.date).slice(0, 3)} {shortDate(l.date)}</span> {l.side ?? 'no side'}{l.date > todayDay ? ' (planned)' : ''}</li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if notice}<p class="muted small" role="status">{notice}</p>{/if}
  <p><button type="button" class="link quiet" onclick={() => void archive()}>Remove this flavour</button></p>
{/if}

<style>
  .back {
    margin: 0 0 0.5rem;
  }
  .back a {
    color: var(--pepper);
    font-weight: 650;
  }
  .title {
    width: 100%;
    padding: 0;
    border: 0;
    border-bottom: 1px dashed transparent;
    background: none;
    color: var(--plum);
    font: inherit;
    font-size: var(--s4);
    font-weight: 750;
    font-stretch: 85%;
    line-height: 1.1;
    outline: none;
  }
  .title:focus {
    border-bottom-color: var(--rule-strong);
  }
  .facts {
    margin: 0.25rem 0 0.9rem;
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem 1rem;
    margin-bottom: 1.5rem;
  }
  .seg {
    display: inline-flex;
    padding: 3px;
    border-radius: 999px;
    background: var(--surface-sunken);
  }
  .seg button {
    min-height: 36px;
    padding: 0 0.8rem;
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
  .rate button {
    width: 36px;
    height: 40px;
    border: 0;
    background: none;
    color: var(--rule-strong);
    font-size: 1.5rem;
    cursor: pointer;
  }
  .rate button.on {
    color: var(--honey);
  }
  section {
    margin-bottom: 1.75rem;
  }
  h2 {
    font-size: var(--s1);
    margin-bottom: 0.2rem;
  }
  .small {
    font-size: var(--s-1);
    margin: 0 0 0.5rem;
  }
  .sides {
    list-style: none;
    margin: 0 0 0.5rem;
    padding: 0;
    display: grid;
    gap: 0.3rem;
  }
  .sides li {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    min-height: 44px;
    padding: 0 0.2rem 0 0.8rem;
    border-radius: var(--radius-sm);
    background: var(--plate);
    border: 1px solid var(--rule);
  }
  .sides li.ai {
    background: transparent;
    border-style: dashed;
  }
  .sides li.ai .sname {
    color: var(--pepper);
  }
  .sname {
    flex: 1;
    font-weight: 600;
  }
  .x {
    width: 36px;
    height: 36px;
    border: none;
    background: none;
    color: var(--pepper);
    font-size: 1.3rem;
    cursor: pointer;
  }
  .add {
    display: flex;
    gap: 0.5rem;
    margin-bottom: 0.6rem;
  }
  .add input {
    flex: 1;
    min-width: 0;
    min-height: 44px;
    padding: 0 0.8rem;
    border-radius: var(--radius-sm);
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
  .note-form {
    display: grid;
    gap: 0.5rem;
    margin: 0.4rem 0 0.8rem;
  }
  .note-form textarea {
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
  .note-form .btn {
    justify-self: start;
  }
  .notes {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .notes li {
    padding: 0.55rem 0;
    border-bottom: 1px solid var(--rule);
  }
  .nbody {
    margin: 0;
    white-space: pre-wrap;
  }
  .nmeta {
    margin: 0.15rem 0 0;
    font-size: var(--s-1);
    display: flex;
    gap: 0.8rem;
  }
  .had {
    margin: 0;
    padding-left: 1.1rem;
  }
  .when {
    font-weight: 700;
  }
</style>
