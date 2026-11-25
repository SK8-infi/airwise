/** Wires the page: form submission, refinement, progress, undo and reset. */

import { requestPlan } from './api.js';
import { byId } from './dom.js';
import {
  field,
  fillProfile,
  readProfile,
  setStatus,
  showFieldError,
  showFieldErrors,
  validate,
} from './form.js';
import { renderPlan, renderProgress } from './render.js';
import { EMPTY, replacePlan, setProgress, undo } from './state.js';
import { readSaved, writeSaved } from './storage.js';

const NETWORK_ERROR = 'Could not reach the planner. Check your connection and try again.';
/** @type {Record<string, import('./state.js').ProgressList>} the list each checkbox updates */
const PROGRESS_LISTS = { routine: 'done', fix: 'applied', swap: 'adopted' };

/**
 * @typedef {import('./state.js').PlanState} PlanState
 * @typedef {import('./form.js').Profile} Profile
 * @typedef {import('./form.js').Field} Field
 * @typedef {{
 *   planForm: HTMLFormElement,
 *   refineForm: HTMLFormElement,
 *   results: HTMLElement,
 *   undoButton: HTMLButtonElement,
 *   pageTitle: string,
 *   state: PlanState,
 * }} Ui the page's elements and the one mutable piece: the current state
 */

/**
 * Connects the planner UI to the API. Call once the DOM is ready. Every change goes through
 * `update`, which saves the new state and renders it.
 */
export function initApp() {
  const results = byId(document, 'results');
  /** @type {Ui} */
  const ui = {
    planForm: /** @type {HTMLFormElement} */ (document.getElementById('plan-form')),
    refineForm: /** @type {HTMLFormElement} */ (document.getElementById('refine-form')),
    results,
    undoButton: /** @type {HTMLButtonElement} */ (results.querySelector('[data-action="undo"]')),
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
    form.addEventListener('input', (event) =>
      showFieldError(/** @type {Field} */ (event.target), ''),
    );
  }
  results.addEventListener('change', (event) => onToggle(ui, event));
  results.addEventListener('click', (event) => onAction(ui, event));
}

/**
 * Shows the plan saved by an earlier visit, if any.
 * @param {Ui} ui
 */
function restore(ui) {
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
 * @param {Ui} ui
 * @param {PlanState} next
 * @param {boolean} [moveFocus] move focus to the plan (only after a user request)
 */
function update(ui, next, moveFocus = false) {
  ui.state = next;
  writeSaved(next.current);
  render(ui, moveFocus);
}

/**
 * @param {Ui} ui
 * @param {boolean} moveFocus
 */
function render(ui, moveFocus) {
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
 * @param {Ui} ui
 */
function refine(ui) {
  const { current } = ui.state;
  if (!current || !validate(ui.refineForm)) return;
  const feedback = /** @type {Field} */ (field(ui.refineForm, 'feedback')).value;
  submit(ui, ui.refineForm, {
    profile: current.profile,
    refine: { plan: current.plan, feedback },
  });
}

/**
 * Requests a plan and shows it, reporting progress in the form's live regions. Refinements
 * keep the user's progress on steps, fixes and swaps that are still in the plan.
 * @param {Ui} ui
 * @param {HTMLFormElement} form the form that triggered the request
 * @param {{ profile: Profile, refine?: object }} body
 */
async function submit(ui, form, body) {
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
 * @param {Ui} ui
 * @param {Event} event
 */
function onToggle(ui, event) {
  const box = /** @type {HTMLInputElement} */ (event.target);
  const list = PROGRESS_LISTS[box.name];
  if (!list || !ui.state.current) return;
  const current = setProgress(ui.state.current, { list, value: box.value, checked: box.checked });
  ui.state = { ...ui.state, current };
  writeSaved(current);
  renderProgress(ui.results, current);
}

/** @type {Record<string, (ui: Ui) => void>} what each `data-action` button does */
const ACTIONS = {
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
    /** @type {HTMLInputElement} */ (ui.planForm.querySelector('input')).focus();
  },
};

/**
 * @param {Ui} ui
 * @param {MouseEvent} event
 */
function onAction(ui, event) {
  const target = /** @type {Element} */ (event.target);
  const action = target.closest('[data-action]')?.getAttribute('data-action');
  if (action && ui.state.current) ACTIONS[action]?.(ui);
}
