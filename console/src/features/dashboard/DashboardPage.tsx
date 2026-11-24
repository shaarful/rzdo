import { EventMap } from './EventMap.tsx'

/** FR-11 to FR-14: map, epi curve, filters and CSV export. Only the map frame exists so far. */
export function DashboardPage() {
  return (
    <section>
      <h1>Zoonotic disease events in South Asia</h1>
      <EventMap />
    </section>
  )
}
