/** YYYY-MM-DD, local calendar. */
export type Day = string

export interface User {
  id: string
  email: string
  displayName: string | null
}

export interface Member {
  id: string
  name: string
  me: boolean
}

export interface Partner {
  status: 'linked' | 'pending'
  email: string
  name?: string | null
}

export interface MealOption {
  id: string
  axis: string
  name: string
}

/** 'both' or a household member's user id. */
export type RatedAs = string

export interface Rating {
  optionId: string | null
  ratedAs: RatedAs
  thumbs: -1 | 1 | null
  stars: number | null
  source?: 'estimate' | 'review' // estimate = rated from memory; review = from a real cook
}

export interface MealNote {
  id: string
  body: string
  reply: string | null
  resolved: boolean
  createdAt: string
  createdBy: string | null
}

export interface Meal {
  id: string
  name: string
  family: string | null // section of related meals, e.g. "Pulled pork"
  tags: string[]
  suggestedTags: string[]
  effort: 1 | 2 | 3 | null
  tips: string | null
  link: string | null
  neverSuggest: boolean
  aliases: string[]
  options: MealOption[]
  cooked: number
  lastCooked: Day | null
  ratings: Rating[]
  hidden: string[] // variation / combination keys taken off the list ("never had it")
  regularEveryDays: number | null // a regular: suggest again after this many days
  coverPhotoId: string | null
  snoozedUntil: Day | null // "not now": out of suggestions until then
  photos: { id: string; entryId: string | null; createdAt: string }[]
  tipSuggestions: { note: string; count: number }[] // cook notes written 2+ times
  notes: MealNote[]
}

/** How much we want to make it: 1 some day, 2 keen, 3 really want. */
export type WantLevel = 1 | 2 | 3

/** A line on the want-to-make scratch pad: the words as typed, and the meal once found. */
export interface WantLine {
  id: string
  text: string
  level: WantLevel
  dishId: string | null
  optionIds: string[]
  createdBy: string | null
  createdAt: string
  updatedAt: string
  done: boolean
  /**
   * What kind of line: a simple new dish (with how to make it), a project to
   * talk through (with notes), or a variation of a meal we make. null: not
   * sorted yet.
   */
  kind: WantKind | null
  kindBy: 'ai' | 'set' | 'meal' | null // who decided: AI, us, or it's linked to a meal we make
  title: string | null // the dish's plain name, from AI
  howTo: string | null // simple: how to make it, simply
  notes: string // project: the running notes, kept by AI from what we say
}

export type WantKind = 'simple' | 'project' | 'variation'

/** One message in a project's conversation with AI. */
export interface WantMessage {
  id: string
  role: 'me' | 'ai'
  text: string
  createdBy: string | null
  createdAt: string
}

/** A want line with its conversation, and an error when AI couldn't help this time. */
export interface WantDetail {
  want: WantLine
  chat: WantMessage[]
  error?: string
  sorted?: boolean
}

export interface Household {
  id: string
  weekStartDay: number // 0 = Monday … 6 = Sunday
  weekStarts?: Day[] // dates a week started on a different day, oldest first
  members: Member[]
  partner: Partner | null
}

export type NightKind = 'dish' | 'freezer' | 'out' | 'leftovers' | 'takeaway'

/** One planned dinner. */
export interface PlanEntry {
  id: string
  date: Day
  slot: string
  kind: NightKind
  status: 'planned' | 'cooked' | 'skipped' | 'swapped' | 'moved'
  dishId: string | null
  optionIds: string[]
  note: string | null
  raw: string | null
  freezerItemId: string | null // a night eating frozen stock
  cookNote: string | null
  leftovers: boolean // covered a lunch
  frozenPortions: number
  tweakRetry: boolean
  reviewedAt: string | null
  updatedAt: string
}

/** One person's opinion of a cook. */
export interface CookReview {
  ratedAs: RatedAs
  thumbs: -1 | 1 | null
  stars: number | null
}

export type ReviewEntry = PlanEntry & { reviews: CookReview[] }

export interface FreezerItem {
  id: string
  dishId: string
  optionIds: string[]
  portions: number
  frozenOn: Day | null
  fromEntryId: string | null
}

export interface Week {
  start: Day
  end: Day
  entries: PlanEntry[]
}

/** A proposed night from typed text, before it's confirmed. */
export interface ParsedNight {
  date: Day
  raw: string
  typed: string
  kind: NightKind
  dishId: string | null
  optionIds: string[]
  confidence: number
  candidates: { dishId: string; name: string; confidence: number }[]
  newName: string | null
  by: 'code' | 'ai'
}

export type Section = 'market' | 'cold' | 'ambient'

export interface ShoppingItem {
  id: string
  name: string
  section: Section
  qty: string | null
  dishIds: string[] // the meals it's for
  checked: boolean
  updatedAt: string
}

/** A meal plan: started on any night, `nights` long; the newest is the current one. */
export interface MealPlanRun {
  id: string
  start: Day
  nights: number
  end: Day
}

export interface ShoppingWeek {
  week: Day
  to: Day // the last night it shops for
  items: ShoppingItem[]
  nights: { entryId: string; date: Day; dishId: string; optionIds: string[] }[] // meal nights to shop for
  usual: Record<string, UsualItem[]> // what each meal needed last time (or AI's first list for it)
  lunches?: ShoppingLunch[] // my lunches on these days
}

/** One of a meal's usual ingredients. `ai`: suggested by AI the first time, not yet put on a list. */
export interface UsualItem {
  name: string
  qty: string | null
  ai: boolean
}

/* ---------- the chicken portal ---------- */

export type FlavourStatus = 'have' | 'try'

export interface Side {
  name: string
  ai: boolean // suggested by AI, not one we added
}

/** A chicken flavour for lunches: "Harissa", "Bulgogi". */
export interface Flavour {
  id: string
  name: string
  status: FlavourStatus // have = we make it; try = want to try it
  stars: number | null
  sides: Side[]
  archived: boolean
  made: number // lunches of it up to today
  lastDate: Day | null
  nextDate: Day | null // the next one planned
}

export interface FlavourNote {
  id: string
  body: string
  createdBy: string | null
  createdAt: string
}

export interface FlavourDetail extends Flavour {
  notes: FlavourNote[] // the experiment log, newest first
  lunches: { date: Day; side: string | null; userId: string }[]
}

/** chicken = a flavour with rice and a side; leftovers = a label (note: which); other = in our words. */
export type LunchKind = 'chicken' | 'leftovers' | 'other'

export interface Lunch {
  date: Day
  kind: LunchKind
  flavourId: string | null
  side: string | null
  note: string | null // what it is, when it isn't chicken
}

export interface ChickenData {
  from: Day
  to: Day
  officeDays: number[] // 0 = Monday
  flavours: Flavour[]
  lunches: Lunch[]
}

/** A lunch as words, on the shopping list builder. */
export interface ShoppingLunch {
  date: Day
  kind: LunchKind
  flavour: string | null
  side: string | null
  note: string | null
}
