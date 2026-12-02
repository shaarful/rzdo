import Feature from 'ol/Feature'
import Map from 'ol/Map'
import Overlay from 'ol/Overlay'
import View from 'ol/View'
import { boundingExtent } from 'ol/extent'
import Point from 'ol/geom/Point'
import TileLayer from 'ol/layer/Tile'
import VectorLayer from 'ol/layer/Vector'
import { fromLonLat } from 'ol/proj'
import OSM from 'ol/source/OSM'
import VectorSource from 'ol/source/Vector'
import { Circle, Fill, Stroke, Style } from 'ol/style'
import { useEffect, useRef, useState } from 'react'

import { formatDate, formatNumber } from '../../shared/format.ts'
import { PRIMARY } from '../../shared/palette.ts'
import type { MapPoint } from './api.ts'

// Roughly the centre of the South Asia Region.
const SOUTH_ASIA = fromLonLat([80, 22])

const markerStyle = new Style({
  image: new Circle({
    radius: 6,
    fill: new Fill({ color: PRIMARY }),
    stroke: new Stroke({ color: '#ffffff', width: 2 }), // surface ring for overlapping markers
  }),
})
const hoverStyle = new Style({
  image: new Circle({
    radius: 8,
    fill: new Fill({ color: '#1757ac' }),
    stroke: new Stroke({ color: '#ffffff', width: 2 }),
  }),
})

/**
 * FR-11 (partly): approved events whose article gave coordinates, as markers. Choropleth,
 * heat map and clustering arrive with GeoDjango in roadmap phase 10.
 */
export function EventMap({ points }: { points: MapPoint[] }) {
  const target = useRef<HTMLDivElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const source = useRef(new VectorSource())
  const map = useRef<Map | null>(null)
  const [selected, setSelected] = useState<MapPoint | null>(null)

  useEffect(() => {
    const overlay = new Overlay({ element: popup.current!, positioning: 'bottom-center', offset: [0, -12] })
    const instance = new Map({
      target: target.current!,
      layers: [
        new TileLayer({ source: new OSM() }),
        new VectorLayer({ source: source.current, style: markerStyle }),
      ],
      overlays: [overlay],
      view: new View({ center: SOUTH_ASIA, zoom: 4 }),
    })
    let hovered: Feature | null = null
    instance.on('pointermove', (event) => {
      const feature = (instance.forEachFeatureAtPixel(event.pixel, (f) => f, { hitTolerance: 6 }) as Feature) ?? null
      if (hovered && hovered !== feature) hovered.setStyle(undefined)
      if (feature) feature.setStyle(hoverStyle)
      hovered = feature
      target.current!.style.cursor = feature ? 'pointer' : ''
    })
    instance.on('click', (event) => {
      const feature = instance.forEachFeatureAtPixel(event.pixel, (f) => f, { hitTolerance: 6 })
      const point = (feature?.get('point') as MapPoint | undefined) ?? null
      setSelected(point)
      overlay.setPosition(point ? fromLonLat([point.longitude, point.latitude]) : undefined)
    })
    map.current = instance
    return () => instance.setTarget(undefined)
  }, [])

  useEffect(() => {
    const vector = source.current
    vector.clear()
    const features = points.map((point) => {
      const feature = new Feature(new Point(fromLonLat([point.longitude, point.latitude])))
      feature.set('point', point)
      return feature
    })
    vector.addFeatures(features)
    if (features.length > 0 && map.current) {
      const extent = boundingExtent(features.map((f) => (f.getGeometry() as Point).getCoordinates()))
      map.current.getView().fit(extent, { padding: [40, 40, 40, 40], maxZoom: 8, duration: 300 })
    }
  }, [points])

  return (
    <div className="map-wrap">
      <div ref={target} className="event-map" />
      <div ref={popup} className="map-popup" hidden={!selected}>
        {selected && (
          <>
            <button type="button" className="close" aria-label="Close" onClick={() => setSelected(null)}>
              ×
            </button>
            <strong>{selected.title}</strong>
            <div>{formatDate(selected.reference_date)}</div>
            <div>
              {formatNumber(selected.confirmed_case_count)} cases · {formatNumber(selected.fatality_count)} deaths
            </div>
          </>
        )}
      </div>
      <p className="muted small map-note">
        {points.length === 0
          ? 'None of the events shown has coordinates in its article.'
          : `${formatNumber(points.length)} events with coordinates. Counts by country and district are below.`}
      </p>
    </div>
  )
}
