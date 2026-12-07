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
import CloseRounded from '@mui/icons-material/CloseRounded'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import { useEffect, useRef, useState } from 'react'

import { useThemeChoice } from '../../app/themeChoice.ts'
import { PALETTES } from '../../palettes.ts'
import { formatDate, formatNumber } from '../../shared/format.ts'
import { COLORS } from '../../theme.ts'
import type { MapPoint } from './api.ts'

// Roughly the centre of the South Asia Region.
const SOUTH_ASIA = fromLonLat([80, 22])

/** A marker: the theme colour with a white ring, so overlapping markers stay apart. */
function marker(color: string, radius: number): Style {
  return new Style({
    image: new Circle({ radius, fill: new Fill({ color }), stroke: new Stroke({ color: '#ffffff', width: 2 }) }),
  })
}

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
  // The map draws on a canvas, which cannot read CSS variables, over tiles that are light in both
  // schemes: markers take the theme's light-scheme primary colour as a value.
  const { id } = useThemeChoice()
  const light = (PALETTES.find((p) => p.id === id) ?? PALETTES[0]).light
  const markerColor = light.primary
  const hoverColor = light.primaryDark
  const layer = useRef<VectorLayer | null>(null)
  const hoverStyle = useRef<Style | null>(null)

  useEffect(() => {
    const overlay = new Overlay({ element: popup.current!, positioning: 'bottom-center', offset: [0, -12] })
    const instance = new Map({
      target: target.current!,
      layers: [
        // Its own canvas (className), so dark mode can dim the tiles without dimming the markers.
        new TileLayer({ source: new OSM(), className: 'basemap' }),
        (layer.current = new VectorLayer({ source: source.current })),
      ],
      overlays: [overlay],
      view: new View({ center: SOUTH_ASIA, zoom: 4 }),
    })
    let hovered: Feature | null = null
    instance.on('pointermove', (event) => {
      const feature = (instance.forEachFeatureAtPixel(event.pixel, (f) => f, { hitTolerance: 6 }) as Feature) ?? null
      if (hovered && hovered !== feature) hovered.setStyle(undefined)
      if (feature && hoverStyle.current) feature.setStyle(hoverStyle.current)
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
    layer.current?.setStyle(marker(markerColor, 6))
    hoverStyle.current = marker(hoverColor, 8)
  }, [markerColor, hoverColor])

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
    <Box className="map-wrap" sx={{ position: 'relative', flex: 1, display: 'flex', flexDirection: 'column' }}>
      <Box
        ref={target}
        className="event-map"
        sx={{
          flex: 1,
          minHeight: { xs: 320, md: 420 },
          borderRadius: 2,
          overflow: 'hidden',
          border: `1px solid ${COLORS.line}`,
          '& .ol-zoom': { top: 10, left: 10 },
          '& .ol-zoom button': { bgcolor: COLORS.surface, color: COLORS.ink, borderRadius: 1.5, width: 30, height: 30 },
          '& .ol-attribution': { fontSize: 11 },
          '.dark & .basemap': { filter: 'brightness(0.82) contrast(1.05)' },
        }}
      />
      <Box
        ref={popup}
        className="map-popup"
        hidden={!selected}
        sx={{
          bgcolor: COLORS.tooltip,
          color: COLORS.tooltipText,
          borderRadius: 2,
          px: 1.75,
          py: 1.25,
          pr: 4.5,
          minWidth: 200,
          maxWidth: 280,
          boxShadow: 6,
          position: 'relative',
          fontSize: '0.8125rem',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {selected && (
          <>
            <IconButton
              size="small"
              aria-label="Close"
              onClick={() => setSelected(null)}
              sx={{ position: 'absolute', top: 4, right: 4, color: COLORS.bandMuted }}
            >
              <CloseRounded fontSize="small" />
            </IconButton>
            <Typography variant="body2" sx={{ fontWeight: 650, mb: 0.5 }}>
              {selected.title}
            </Typography>
            <div>{formatDate(selected.reference_date)}</div>
            <div>
              {formatNumber(selected.confirmed_case_count)} cases, {formatNumber(selected.fatality_count)} deaths
            </div>
          </>
        )}
      </Box>
      <Typography variant="caption" color="text.secondary" component="p" className="map-note" sx={{ mt: 1 }}>
        {points.length === 0
          ? 'None of the events shown has coordinates in its article.'
          : `${formatNumber(points.length)} events with coordinates. Counts by country and district are under By place.`}
      </Typography>
    </Box>
  )
}
