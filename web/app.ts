/** Wires the page: form submission, refinement, progress, undo and reset. */

import type { Profile } from '../src/plan/schemas.ts';
import { requestPlan } from './api.ts';
import { byId } from './dom.ts';
import {
  type Field,
  field,
  fillProfile,
  readProfile,
  setStatus,
  showFieldError,
  showFieldErrors,
  validate,
} from './form.ts';
import { renderPlan, renderProgress } from './render.ts';
import {
  EMPTY,
  type PlanState,
  type ProgressList,
  replacePlan,
  setProgress,
  undo,
} from './state.ts';
import { readSaved, writeSaved } from './storage.ts';

const NETWORK_ERROR = 'Could not reach the planner. Check your connection and try again.';
/** The progress list each checkbox updates. */
const PROGRESS_LISTS: Record<string, ProgressList> = {
  routine: 'done',
  fix: 'applied',
  swap: 'adopted',
};

/** The page's elements and the one mutable piece: the current state. */
interface Ui {
  planForm: HTMLFormElement;
  refineForm: HTMLFormElement;
  results: HTMLElement;
  undoButton: HTMLButtonElement;
  pageTitle: string;
  state: PlanState;
}

/**
 * Connects the planner UI to the API. Call once the DOM is ready. Every change goes through
 * `update`, which saves the new state and renders it.
 */
export function initApp() {
  const results = byId(document, 'results');

  const ui: Ui = {
    planForm: document.getElementById('plan-form') as HTMLFormElement,
    refineForm: document.getElementById('refine-form') as HTMLFormElement,
    results,
    undoButton: results.querySelector('[data-action="undo"]') as HTMLButtonElement,
    pageTitle: document.title,
    state: { ...EMPTY, current: readSaved() },
  };
  restore(ui);
  ui.planForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (validate(ui.planForm)) submit(ui, ui.planForm, { profile: readProfile(ui.planForm) });
  });
  ui.refineForm.addEventListener('submit', (event) => {
    event.preventDefault();
    refine(ui);
  });
  for (const form of [ui.planForm, ui.refineForm]) {
    form.addEventListener('input', (event) => showFieldError(event.target as Field, ''));
  }
  results.addEventListener('change', (event) => onToggle(ui, event));
  results.addEventListener('click', (event) => onAction(ui, event));
}

/**
 * Shows the plan saved by an earlier visit, if any.
 */
function restore(ui: Ui) {
  const { current } = ui.state;
  if (!current) return;
  try {
    fillProfile(ui.planForm, current.profile);
    render(ui, false);
  } catch {
    update(ui, EMPTY); // A plan stored by an older version must never break the page.
  }
}

/**
 * Saves a new state and shows its plan, or hides the results when there is none.
 * @param moveFocus move focus to the plan (only after a user request)
 */
function update(ui: Ui, next: PlanState, moveFocus: boolean = false) {
  ui.state = next;
  writeSaved(next.current);
  render(ui, moveFocus);
}

function render(ui: Ui, moveFocus: boolean) {
  const { current, previous } = ui.state;
  ui.results.hidden = !current;
  if (!current) {
    document.title = ui.pageTitle;
    return;
  }
  renderPlan(ui.results, current);
  ui.undoButton.hidden = !previous; // Replacing a plan is always reversible (WCAG 3.3.6).
  document.title = `${current.plan.headline} · AirWise`;
  if (!moveFocus) return;
  byId(document, 'plan-title').focus({ preventScroll: true });
  ui.results.scrollIntoView({ block: 'start' }); // Smooth unless the user prefers reduced motion.
}

/**
 * Sends the current plan back with the user's feedback.
 */
function refine(ui: Ui) {
  const { current } = ui.state;
  if (!current || !validate(ui.refineForm)) return;
  const feedback = (field(ui.refineForm, 'feedback') as Field).value;
  submit(ui, ui.refineForm, {
    profile: current.profile,
    refine: { plan: current.plan, feedback },
  });
}

/**
 * Requests a plan and shows it, reporting progress in the form's live regions. Refinements
 * keep the user's progress on steps, fixes and swaps that are still in the plan.
 * @param form the form that triggered the request
 */
async function submit(ui: Ui, form: HTMLFormElement, body: { profile: Profile; refine?: object }) {
  if (form.getAttribute('aria-busy') === 'true') return;
  setStatus(form, {
    message: 'Checking your air and planning your day. This usually takes about 15 seconds…',
    busy: true,
  });
  try {
    const result = await requestPlan(body);
    if (!result.plan) {
      const elsewhere = showFieldErrors(form, result.fields);
      setStatus(form, { error: [result.error, ...elsewhere].join(' ') });
      return;
    }
    const isRefinement = form === ui.refineForm;
    if (isRefinement) form.reset();
    setStatus(form, { message: 'Your plan is ready.' });
    const next = { profile: body.profile, plan: result.plan };
    update(ui, replacePlan(ui.state, next, { keepProgress: isRefinement }), true);
  } catch {
    setStatus(form, { error: NETWORK_ERROR });
  }
}

/**
 * Records a step done, a fix applied or a swap adopted when its checkbox changes. Only the
 * progress line is re-rendered, so focus stays on the checkbox.
 */
function onToggle(ui: Ui, event: Event) {
  const box = event.target as HTMLInputElement;
  const list = PROGRESS_LISTS[box.name];
  if (!list || !ui.state.current) return;
  const current = setProgress(ui.state.current, { list, value: box.value, checked: box.checked });
  ui.state = { ...ui.state, current };
  writeSaved(current);
  renderProgress(ui.results, current);
}

/** what each `data-action` button does */
const ACTIONS: Record<string, (ui: Ui) => void> = {
  print: () => window.print(),
  undo: (ui) => {
    const restored = ui.state.previous;
    if (!restored) return;
    update(ui, undo(ui.state), true);
    fillProfile(ui.planForm, restored.profile);
  },
  reset: (ui) => {
    if (!window.confirm('Start over? Your current plan will be cleared.')) return;
    update(ui, EMPTY);
    ui.planForm.reset();
    (ui.planForm.querySelector('input') as HTMLInputElement).focus();
  },
};

function onAction(ui: Ui, event: MouseEvent) {
  const target = event.target as Element;
  const action = target.closest('[data-action]')?.getAttribute('data-action');
  if (action && ui.state.current) ACTIONS[action]?.(ui);
}
