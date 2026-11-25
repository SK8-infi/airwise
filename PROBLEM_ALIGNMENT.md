# Problem alignment

> Create a **GenAI-powered assistant** (C1) that helps **families and communities** (C2)
> navigate **severe winter smog and urban air pollution** (C3). The application should suggest
> **low-emission daily routines** (C4), **indoor air quality hacks** (C5), and **sustainable
> alternatives** (C6) tailored to their **location** (C7) and **lifestyle** (C8), while
> **clearly explaining the direct impact of their choices** (C9).

## Clause by clause

**C1. GenAI-powered assistant.** Google Gemini writes each plan from computed facts, using a
JSON Schema generated from the app's Zod schema, and revises it from plain-language feedback
("Refine with AI"). Every Gemini plan is checked against the computed facts before it is shown, and a rejected plan is sent back with the problems named. The plan says which model wrote it. If every model is unavailable, built-in
rules write the plan from the same live data and the page says so, so the assistant still helps
when quotas run out. Code: [planner.js](src/plan/planner.js), [prompt.js](src/plan/prompt.js),
[rules.js](src/plan/rules.js).

**C2. Families and communities.** "Who is this plan for?" offers a household (up to 30 people)
or a residents' association, school or college, workplace, or community centre or place of
worship (up to 50,000 people). For a group, Gemini writes for the organiser (a shared schedule
for assemblies, breaks, sports or shifts; fixes for the shared building; group actions such as
a carpool scheme or a no-burning pledge), and each swap's saving is scaled to the whole group.
Advice is given for each vulnerable group: children, older adults, pregnancy, asthma or lung
conditions, heart conditions and outdoor workers. Code: [schemas.js](src/plan/schemas.js),
[impact.js](src/plan/impact.js).

**C3. Severe winter smog and urban air pollution.** Live US AQI, PM2.5 and PM10 for the place,
the AQI band in words, how many times above the WHO 24-hour PM2.5 guideline it is, mask advice
for the band, and a 24-hour PM2.5 forecast as a chart and a table. Code:
[client.js](src/air/client.js), [exposure.js](src/air/exposure.js).

**C4. Low-emission daily routines.** Code finds the cleanest and dirtiest 3-hour daytime
windows in the forecast. The routine moves errands, exercise, play and airing the home into the
cleanest window and keeps people indoors in the dirtiest. Each step can be ticked off or added
to Google Calendar. Low-emission choices for getting around appear as swaps (C6).

**C5. Indoor air quality hacks.** Three to six fixes labelled by cost (free, low, medium) and
effort, shaped by the cooking fuel, heating and whether there is already a purifier: sealing
gaps, when to open and close windows, wet cleaning, kitchen ventilation, a purifier or a DIY
box-fan filter, and avoiding indoor smoke sources.

**C6. Sustainable alternatives.** Eleven swaps: metro, bus, carpool, walking or cycling, an
electric two-wheeler, a remote day, LPG or induction cooking, electric heating, no waste
burning, and no incense or mosquito coils. Code drops any swap that would not help this
household (for example, "take the metro" for someone who already does), so the AI can only
choose from swaps that make a difference.

**C7. Tailored to their location.** The place typed is geocoded, and readings and forecasts are
for those coordinates, in the place's own time zone (which the calendar links also use).

**C8. Tailored to their lifestyle.** Commute mode, distance and days, cooking fuel, heating,
purifier, vulnerable groups, free-text notes (night shifts, budget, a child's school walk) and
one of six languages all change the plan and its figures.

**C9. Clearly explaining the direct impact of their choices.**

- Every routine step, fix and swap carries a plain-language "why".
- Swaps show **CO₂ saved per week and per year** from the household's own trips, or the
  **change in indoor smoke** (high, low, none) for fuel swaps, or the source of smoke removed.
- "How this was worked out" shows the arithmetic, for example
  `12 km × 2 trips × 5 days × (0.16 petrol car − 0.03 metro) kg/km = 15.6 kg CO₂ a week`, and
  labels each factor as a published figure or a stated assumption.
- The forecast states how much less PM2.5 someone breathes by going out in the cleanest hours:
  a percentage and about how many micrograms per hour outdoors.
- Ticking swaps adds up their combined impact.

## Where the numbers come from

| Figure                     | Source                                                                                   |
| -------------------------- | ---------------------------------------------------------------------------------------- |
| AQI, PM2.5, PM10, forecast | Open-Meteo Air Quality API (Copernicus CAMS), live                                       |
| AQI bands                  | US EPA AQI categories                                                                    |
| WHO multiple               | WHO 2021 guideline: 15 µg/m³ PM2.5 over 24 hours                                         |
| PM2.5 avoided per hour     | Window averages × 1 m³ of air an hour (US EPA Exposure Factors Handbook range)           |
| Commute CO₂                | Per-km factors in [impact.js](src/plan/impact.js), each labelled published or assumption |
| Indoor smoke levels        | WHO guidance on household air pollution                                                  |

## Deliberately not done

- **No medical advice:** the plan gives general precautions and says to see a doctor for
  breathlessness, chest pain or a worsening cough; it never diagnoses or suggests doses.
- **No invented numbers:** the AI is told never to invent readings, health statistics or
  emission figures; every reading and impact figure on screen is computed by code.
- **No location tracking:** the user types a city; the browser's geolocation is disabled by
  policy.
