import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ApiError, HarmBlockThreshold, HarmCategory, ThinkingLevel } from '@google/genai';
import { SYSTEM_INSTRUCTION } from '../src/plan/prompt.ts';
import { PLAN_JSON_SCHEMA } from '../src/plan/schemas.ts';
import { aiPlan, fakeAi, fakeAir } from './helpers.ts';
import { appError, planner, request } from './support/planner.ts';

describe('createPlanner', () => {
  it('asks Gemini for schema-constrained JSON with low-latency thinking', async () => {
    const ai = fakeAi();
    const signal = new AbortController().signal;
    await planner(ai).createPlan(request(), { signal });

    const [call] = ai.calls;
    assert.equal(call.model, 'gemini-test');
    assert.match(call.contents, /<profile>/);
    assert.deepEqual(call.config, {
      systemInstruction: SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseJsonSchema: PLAN_JSON_SCHEMA,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      safetySettings: [
        HarmCategory.HARM_CATEGORY_HARASSMENT,
        HarmCategory.HARM_CATEGORY_HATE_SPEECH,
        HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
        HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
      ].map((category) => ({ category, threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE })),
      abortSignal: signal,
    });
  });

  it('fetches live air for the household’s location and cancels it with the request', async () => {
    const air = fakeAir();
    const signal = new AbortController().signal;
    await planner(fakeAi(), ['gemini-test'], air).createPlan(request({ location: 'Lucknow' }), {
      signal,
    });
    assert.deepEqual(air.calls, [{ location: 'Lucknow', options: { signal } }]);
  });

  it('returns the plan with live air facts and computed swap impacts', async () => {
    const plan = await planner(fakeAi()).createPlan(request());
    assert.equal(plan.headline, aiPlan().headline);
    assert.equal(plan.air.aqi, 172);
    assert.equal(plan.swaps[0]?.impact.kind, 'co2');
    assert.equal(plan.author, 'gemini-test', 'the plan says which model wrote it');
  });

  it('does not ask Gemini when the air data is unavailable', async () => {
    const ai = fakeAi();
    const failing = fakeAir(() => {
      throw new Error('Live air-quality data is unavailable');
    });
    await assert.rejects(planner(ai, ['gemini-test'], failing).createPlan(request()));
    assert.equal(ai.calls.length, 0);
  });

  it('reuses the answer for identical requests but not for different ones', async () => {
    const ai = fakeAi();
    const service = planner(ai);
    await service.createPlan(request());
    await service.createPlan(request());
    await service.createPlan(request({ household: 5 }));
    assert.equal(ai.calls.length, 2);
  });

  it('sends refinement feedback to the model', async () => {
    const ai = fakeAi();
    await planner(ai).createPlan({
      ...request(),
      refine: { plan: aiPlan(), feedback: 'No purifier' },
    });
    assert.match(ai.calls[0].contents, /<feedback>\n"No purifier"/);
  });

  it('rejects malformed or incomplete AI output with 502', async () => {
    await assert.rejects(
      planner(fakeAi(() => ({ text: '{"title":' }))).createPlan(request()),
      appError(502),
    );
    await assert.rejects(
      planner(fakeAi(() => ({ text: '{"title":"Only a title"}' }))).createPlan(request()),
      appError(502),
    );
    await assert.rejects(planner(fakeAi(() => ({}))).createPlan(request()), appError(502));
  });

  it('explains blocked prompts and withheld answers with 422, trying no other model', async () => {
    const blocked = fakeAi(() => ({ promptFeedback: { blockReason: 'SAFETY' } }));
    await assert.rejects(planner(blocked).createPlan(request()), appError(422));
    const withheld = fakeAi(() => ({ candidates: [{ finishReason: 'SAFETY' }] }));
    await assert.rejects(
      planner(withheld, ['first', 'second']).createPlan(request()),
      appError(422),
    );
    assert.equal(withheld.calls.length, 1);
    const finished = fakeAi(() => ({
      candidates: [{ finishReason: 'STOP' }],
      text: JSON.stringify(aiPlan()),
    }));
    assert.ok(await planner(finished).createPlan(request()));
  });

  it('maps timeouts, overload and outages to clear statuses', async () => {
    const failing = (error: unknown) =>
      planner(
        fakeAi(() => {
          throw error;
        }),
      ).createPlan(request());
    await assert.rejects(failing(new DOMException('Timed out', 'AbortError')), appError(504));
    await assert.rejects(
      failing(new ApiError({ message: 'Deadline expired', status: 504 })),
      appError(504),
    );
    await assert.rejects(
      failing(new ApiError({ message: 'Quota exceeded', status: 429 })),
      appError(503),
    );
    await assert.rejects(
      failing(new ApiError({ message: 'High demand', status: 503 })),
      appError(503),
    );
    await assert.rejects(
      failing(new ApiError({ message: 'Internal', status: 500 })),
      appError(502),
    );
    await assert.rejects(failing(new TypeError('fetch failed')), appError(502));
  });

  it('does not cache failures', async () => {
    let attempt = 0;
    const ai = fakeAi(() =>
      ++attempt === 1 ? { text: 'oops' } : { text: JSON.stringify(aiPlan()) },
    );
    const service = planner(ai);
    await assert.rejects(service.createPlan(request()), appError(502));
    assert.equal((await service.createPlan(request())).headline, aiPlan().headline);
  });
});
