import Map from 'ol/Map'
import View from 'ol/View'
import TileLayer from 'ol/layer/Tile'
import { fromLonLat } from 'ol/proj'
import OSM from 'ol/source/OSM'
import { useEffect, useRef } from 'react'

// Roughly the centre of the South Asia Region.
const SOUTH_ASIA = fromLonLat([80, 22])

/** The OpenLayers map. Event layers (FR-11) are added here once the analytics API exists. */
export function EventMap() {
  const target = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const map = new Map({
      target: target.current!,
      layers: [new TileLayer({ source: new OSM() })],
      view: new View({ center: SOUTH_ASIA, zoom: 4 }),
    })
    return () => map.setTarget(undefined)
  }, [])

  return <div ref={target} className="event-map" />
}
