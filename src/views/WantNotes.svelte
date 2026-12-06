<script lang="ts">
  /**
   * A project on the want-to-make list (lamprais): talk it through with AI
   * and it keeps the notes. Everything we say is saved the moment we send it;
   * AI replies and rewrites the notes to include it. The notes are ours to
   * edit too, and the next message builds on our edit.
   */
  import { api } from '../lib/api'
  import PlanOnto from '../components/PlanOnto.svelte'
  import { loadMeals } from '../lib/meals.svelte'
  import { app } from '../lib/state.svelte'
  import type { WantDetail, WantMessage } from '../lib/types'
  import { put, sortLine, tickWant } from '../lib/wants.svelte'

  let { id }: { id: string } = $props()

  let detail = $state<WantDetail | null>(null)
  let loadError = $state('')
  let error = $state('')
  let message = $state('')
  let sending = $state<string | null>(null) // the words on their way, shown until AI answers
  let notesDraft = $state<string | null>(null) // typed in the notes, not yet saved
  let savingNotes = $state(false)
  let thread = $state<HTMLOListElement>()
  let messageEl = $state<HTMLTextAreaElement>()

  $effect(() => {
    const want = id
    detail = null
    loadError = ''
    void loadMeals()
    api
      .want(want)
      .then((r) => want === id && show(r))
      .catch((e) => (loadError = e instanceof Error ? e.message : String(e)))
  })

  function show(r: WantDetail): void {
    detail = { want: r.want, chat: r.chat }
    put(r.want)
    if (r.error) error = r.error
    queueMicrotask(() => thread?.lastElementChild?.scrollIntoView({ block: 'nearest' }))
  }

  const want = $derived(detail?.want)
  const name = $derived(want ? want.title || want.text : '')
  const twoOfUs = $derived((app.household?.members.length ?? 0) > 1)
  const speaker = (m: WantMessage): string => {
    if (m.role === 'ai') return 'AI'
    const who = app.household?.members.find((x) => x.id === m.createdBy)
    return twoOfUs && who && !who.me ? who.name : 'You'
  }

  function grow(el: HTMLTextAreaElement): void {
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }
  function autosize(el: HTMLTextAreaElement) {
    queueMicrotask(() => grow(el))
  }

  async function saveNotes(): Promise<void> {
    if (notesDraft === null || !want) return
    if (notesDraft.trim() === want.notes.trim()) {
      notesDraft = null
      return
    }
    savingNotes = true
    error = ''
    try {
      const { want: w } = await api.updateWant(want.id, { notes: notesDraft })
      put(w)
      if (detail) detail.want = w
      notesDraft = null
    } catch (e) {
      error = e instanceof Error ? e.message : String(e)
    } finally {
      savingNotes = false
    }
  }

  async function send(): Promise<void> {
    const text = message.trim()
    if (!text || !want || sending) return
    error = ''
    await saveNotes() // the reply builds on our edit, not over it
    sending = text
    message = ''
    if (messageEl) messageEl.style.height = 'auto'
    queueMicrotask(() => thread?.lastElementChild?.scrollIntoView({ block: 'nearest' }))
    try {
      show(await api.chatWant(want.id, text))
    } catch (e) {
      message = text // not saved: keep the words to send again
      error = e instanceof Error ? e.message : String(e)
    } finally {
      sending = null
    }
  }

  function onMessageKey(e: KeyboardEvent): void {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault()
      void send()
    }
  }

  async function makeSimple(): Promise<void> {
    if (!want) return
    error = ''
    const r = await sortLine(want.id, 'simple')
    if (r) window.location.hash = '#/want'
  }

  async function madeIt(): Promise<void> {
    if (!want) return
    try {
      await tickWant(want.id)
      window.location.hash = '#/want'
    } catch (e) {
      error = e instanceof Error ? e.message : String(e)
    }
  }
</script>

<p class="back"><a href="#/want">Want to make</a></p>

{#if loadError}
  <p class="error" role="alert">{loadError}</p>
{:else if !detail || !want}
  <p class="muted">Loading…</p>
{:else}
  <h1>{name}</h1>
  {#if want.title && want.title.toLowerCase() !== want.text.toLowerCase()}<p class="muted said">“{want.text}”</p>{/if}

  <section aria-labelledby="notes-title">
    <div class="head">
      <h2 id="notes-title">Notes</h2>
      {#if savingNotes}<span class="muted small">Saving…</span>{:else if sending}<span class="muted small">Updating…</span>{/if}
    </div>
    <textarea
      class="notes"
      class:empty={!want.notes && notesDraft === null}
      value={notesDraft ?? want.notes}
      use:autosize
      oninput={(e) => ((notesDraft = e.currentTarget.value), grow(e.currentTarget))}
      onblur={() => void saveNotes()}
      placeholder="Nothing yet. Talk it through below and the notes build up here: what's in it, where to get things, what you've decided."
      aria-label="Notes"
      autocapitalize="sentences"></textarea>
    <p class="muted small">Kept from what you say below. Edit them any time.</p>
  </section>

  <section aria-labelledby="talk-title">
    <h2 id="talk-title">Talk it through</h2>
    {#if detail.chat.length || sending}
      <ol class="thread" bind:this={thread}>
        {#each detail.chat as m (m.id)}
          <li class={m.role}>
            <span class="who">{speaker(m)}</span>
            <p>{m.text}</p>
          </li>
        {/each}
        {#if sending}
          <li class="me pending"><span class="who">You</span><p>{sending}</p></li>
          <li class="ai pending" aria-live="polite"><span class="who">AI</span><p class="muted">Thinking…</p></li>
        {/if}
      </ol>
    {:else}
      <p class="muted small">Say whatever you've got: where you had it, what's in it, what you're unsure about. Ask questions too.</p>
    {/if}
    <form class="say" onsubmit={(e) => { e.preventDefault(); void send() }}>
      <textarea
        rows="1"
        bind:value={message}
        bind:this={messageEl}
        oninput={(e) => grow(e.currentTarget)}
        onkeydown={onMessageKey}
        placeholder={detail.chat.length ? 'Reply, or add an idea' : 'Start with what you know'}
        aria-label="Say something about it"
        autocapitalize="sentences"
        enterkeyhint="send"></textarea>
      <button class="btn btn-primary" type="submit" disabled={!message.trim() || Boolean(sending)}>Send</button>
    </form>
  </section>

  {#if error}<p class="error small" role="alert">{error}</p>{/if}

  <div class="end">
    <PlanOnto dishId={want.dishId} optionIds={want.optionIds} words={want.text} label={name} />
    <button type="button" class="link quiet" onclick={() => void madeIt()}>We made it</button>
    <button type="button" class="link quiet" onclick={() => void makeSimple()}>It's simpler than that</button>
  </div>
{/if}

<style>
  .back {
    margin: 0 0 0.5rem;
  }
  .back a {
    color: var(--pepper);
    font-weight: 650;
  }
  h1 {
    margin-bottom: 0.15rem;
  }
  .said {
    margin: 0 0 1rem;
  }
  section {
    margin: 1rem 0 1.5rem;
  }
  .head {
    display: flex;
    align-items: baseline;
    gap: 0.75rem;
  }
  h2 {
    font-size: var(--s1);
    margin-bottom: 0.3rem;
  }
  .small {
    font-size: var(--s-1);
    margin: 0.3rem 0 0;
  }
  /* The notepad: reads as a page of notes, types as one. */
  .notes {
    display: block;
    width: 100%;
    min-height: 6rem;
    padding: 0.75rem 0.9rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--rule);
    background: var(--plate);
    color: var(--plum);
    font: inherit;
    font-size: 1rem;
    line-height: 1.5;
    resize: none;
    overflow: hidden;
  }
  .notes.empty {
    border-style: dashed;
    background: transparent;
  }
  .notes:focus {
    outline: 2px solid var(--plum);
    outline-offset: 1px;
  }
  .thread {
    list-style: none;
    margin: 0 0 0.75rem;
    padding: 0;
    display: grid;
    gap: 0.5rem;
  }
  .thread li {
    max-width: 88%;
    padding: 0.45rem 0.75rem 0.55rem;
    border-radius: var(--radius-sm);
  }
  .thread li.ai {
    justify-self: start;
    background: var(--plate);
    border: 1px solid var(--rule);
  }
  .thread li.me {
    justify-self: end;
    background: var(--surface-sunken);
  }
  .thread li.pending {
    opacity: 0.7;
  }
  .thread p {
    margin: 0;
    white-space: pre-wrap;
  }
  .who {
    display: block;
    font-size: var(--s-1);
    font-weight: 650;
    color: var(--pepper);
  }
  .say {
    display: flex;
    align-items: flex-end;
    gap: 0.5rem;
  }
  .say textarea {
    flex: 1;
    min-width: 0;
    min-height: 44px;
    padding: 0.6rem 0.8rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--rule-strong);
    background: var(--plate);
    color: var(--plum);
    font: inherit;
    font-size: 1.0625rem; /* 17px+: no zoom on focus on iOS */
    line-height: 1.35;
    resize: none;
    overflow: hidden;
  }
  .end {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.5rem 1.2rem;
    margin-top: 0.5rem;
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
</style>
