import { api } from './api'
import { addDays, today } from './dates'
import { currentPlan, loadPlans } from './plans.svelte'
import type { ChickenData, Day, Flavour, Lunch } from './types'

/**
 * The chicken portal: my office days, our flavours and my lunches for the
 * current plan's days (or the next two weeks when there's no plan running).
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

export async function loadChicken(): Promise<void> {
  try {
    const { from, to } = await lunchRange()
    chicken.data = await api.chicken(from, to, today())
    chicken.error = ''
  } catch (e) {
    if (!chicken.data) chicken.error = e instanceof Error ? e.message : String(e)
  }
}

export const flavourName = (flavours: Flavour[], id: string | null): string => flavours.find((f) => f.id === id)?.name ?? 'Chicken'

/** "Harissa chicken, rice, roast carrots" / "Leftover dahl". */
export function lunchText(l: Lunch, flavours: Flavour[]): string {
  if (l.kind === 'other') return l.note ?? 'Something else'
  const name = flavourName(flavours, l.flavourId)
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
