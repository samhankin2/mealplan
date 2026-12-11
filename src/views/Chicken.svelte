<script lang="ts">
  /**
   * Chicken flavours: the ones we make and the ones we want to try, each with
   * its own page to experiment on (sides, notes, stars). Lunches themselves
   * are planned on the Week view, under each dinner.
   */
  import { api } from '../lib/api'
  import { chicken, loadChicken } from '../lib/chicken.svelte'
  import { shortDate, weekdayName } from '../lib/dates'
  import type { Flavour, FlavourStatus } from '../lib/types'

  $effect(() => {
    void loadChicken()
  })

  const data = $derived(chicken.data)
  const flavours = $derived(data?.flavours ?? [])
  const have = $derived(flavours.filter((f) => f.status === 'have'))
  const toTry = $derived(flavours.filter((f) => f.status === 'try'))

  let error = $state('')
  let notice = $state('')
  let newFlavours = $state('')
  let newStatus = $state<FlavourStatus>('have')

  async function addFlavours(): Promise<void> {
    error = ''
    notice = ''
    if (!newFlavours.trim()) return
    try {
      const { ids } = await api.addFlavours(newFlavours, newStatus)
      newFlavours = ''
      await loadChicken()
      notice = `Added ${ids.length} flavour${ids.length === 1 ? '' : 's'}.`
    } catch (e) {
      error = e instanceof Error ? e.message : String(e)
    }
  }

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
<p class="muted intro">Our lunch flavours, to experiment with. Plan each day's lunch on <a href="#/week">the plan</a>.</p>

{#if chicken.error}<p class="error" role="alert">{chicken.error}</p>{/if}

{#if !data}
  <p class="muted">Loading…</p>
{:else}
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
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {#if notice}<p class="muted small" role="status">{notice}</p>{/if}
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
