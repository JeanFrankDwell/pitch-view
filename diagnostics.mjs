import { createSources, referenceBoard } from './src/providers.mjs'
import { timeCN } from './src/engine.mjs'

const sources = createSources()
const now = Date.now(),
  day = (t) => timeCN(t).slice(0, 10)
const [schedule, results] = await Promise.allSettled([
  sources.matches(),
  sources.results(day(now - 14 * 86400000), day(now)),
])
const id = Number(process.argv[2] || schedule.value?.rows[0]?.id)
if (Number.isSafeInteger(id) && id > 0)
  await Promise.allSettled([sources.squad(id, false), sources.squad(id, true)])
const reference = await referenceBoard()
console.log(
  JSON.stringify(
    {
      ...sources.status(),
      scheduleRows: schedule.value?.rows.length ?? null,
      resultRows: results.value?.length ?? null,
      squadMatch: id || null,
      reference: {
        requests: reference.total,
        success: reference.success,
        fixtures: reference.events.length,
      },
    },
    null,
    2,
  ),
)
if (!schedule.value || !results.value) process.exitCode = 2
