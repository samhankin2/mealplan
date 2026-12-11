import { api } from './api'
import { addDays, today } from './dates'
import { currentPlan, loadPlans } from './plans.svelte'
import type { ChickenData, Day, Flavour, Lunch } from './types'

/**
 * Lunches and flavours: our flavours and my lunch for each day, loaded for the
 * days on screen (the plan's nights on the Week view; the current plan, or the
 * next two weeks, elsewhere).
 */
export const chicken = $state({
  data: null as ChickenData | null,
  error: '',
  busy: false,
})

/** The days lunches are planned for: the current plan's, from today when it's under way. */
export async function lunchRange(): Promise<{ from: Day; to: Day }> {
  await loadPlans()
  const t = today()
  const plan = currentPlan()
  if (plan && plan.end >= t) return { from: plan.start, to: plan.end }
  return { from: t, to: addDays(t, 13) }
}

/** `range`: the days to load lunches for; left out, the current plan's. */
export async function loadChicken(range?: { from: Day; to: Day }): Promise<void> {
  try {
    const { from, to } = range ?? (await lunchRange())
    chicken.data = await api.chicken(from, to, today())
    chicken.error = ''
  } catch (e) {
    if (!chicken.data) chicken.error = e instanceof Error ? e.message : String(e)
  }
}

export const flavourName = (flavours: Flavour[], id: string | null): string => flavours.find((f) => f.id === id)?.name ?? 'Chicken'

export const lunchOn = (date: Day): Lunch | undefined => chicken.data?.lunches.find((l) => l.date === date)

/**
 * "Harissa chicken, rice, roast carrots" / "Leftovers: Thursday's curry" / "Toastie".
 * `short` (a line on the plan): rice goes without saying, "Harissa + roast carrots".
 */
export function lunchText(l: Lunch, flavours: Flavour[], short = false): string {
  if (l.kind === 'other') return l.note ?? 'Something else'
  if (l.kind === 'leftovers') return l.note ? `Leftovers: ${l.note}` : 'Leftovers'
  const name = flavourName(flavours, l.flavourId)
  if (short) return [name, l.side?.toLowerCase()].filter(Boolean).join(' + ')
  const chickenWord = /chicken/i.test(name) ? name : `${name} chicken`
  return [chickenWord, 'rice', l.side?.toLowerCase()].filter(Boolean).join(', ')
}

export function putLunch(lunch: Lunch | null, date: Day): void {
  if (!chicken.data) return
  const rest = chicken.data.lunches.filter((l) => l.date !== date)
  chicken.data.lunches = lunch ? [...rest, lunch].sort((a, b) => a.date.localeCompare(b.date)) : rest
}

/** "made 3 times, last 2 Dec" style facts are built in the view; this keeps the list fresh after an edit. */
export function putFlavour(f: Flavour): void {
  if (!chicken.data) return
  const rest = chicken.data.flavours.filter((x) => x.id !== f.id)
  chicken.data.flavours = f.archived ? rest : [...rest, f].sort((a, b) => a.name.localeCompare(b.name))
}
