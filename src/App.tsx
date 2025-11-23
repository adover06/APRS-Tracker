
import { useRef, useEffect, useState } from 'react'
import mapboxgl from 'mapbox-gl'
import 'mapbox-gl/dist/mapbox-gl.css'

function App() {
  const mapRef = useRef<mapboxgl.Map | null>(null)
  const mapContainerRef = useRef<HTMLDivElement | null>(null)

  const [is3D, setIs3D] = useState(false)
  const [mapLoaded, setMapLoaded] = useState(false)
  // Time window (epoch seconds). Default: last 2 weeks.
  const nowSec = Math.floor(Date.now() / 1000)
  const twoWeeks =  60 * 60 * 14 * 24
  const defaultStart = nowSec - twoWeeks
  const defaultEnd = nowSec
  const [startEpoch, setStartEpoch] = useState<number>(defaultStart)
  const [endEpoch, setEndEpoch] = useState<number>(defaultEnd)
  const [lastRequestUrl, setLastRequestUrl] = useState<string | null>(null)
  const [lastResponseRaw, setLastResponseRaw] = useState<any>(null)
  const [lastFetchError, setLastFetchError] = useState<string | null>(null)
  const [swapDetected, setSwapDetected] = useState<boolean>(false)

  useEffect(() => {
    // Use env var for the Mapbox token
    mapboxgl.accessToken = import.meta.env.VITE_MAPBOX_ACCESS_TOKEN || ''

    const container = mapContainerRef.current
    if (!container) {
      console.error('Map container not found: mapContainerRef.current is null')
      return
    }

    // Provide required options: style + initial view
    mapRef.current = new mapboxgl.Map({
      container,
      style: 'mapbox://styles/adover06/cmhxt49k8002z01r83u9e9wq2',
      center: [-121, 37],
      zoom: 7,
    })

    // mark loaded so controls can be used
    mapRef.current.on('load', () => {
      setMapLoaded(true)
    })

    return () => {
      if (mapRef.current) {
        mapRef.current.remove()
        mapRef.current = null
      }
    }
  }, [])

  // Ensure container has size — otherwise the map will be invisible
  // Make the parent a flex container and center the map container

  const enable3D = (map: mapboxgl.Map) => {
    // Smoothly tilt the map and add a 3D buildings layer if available
    map.easeTo({ pitch: 60, bearing: -20, duration: 1000 })

    try {
      const style = map.getStyle() as any
      // check for composite source (Mapbox Streets)
      if (map.getSource('composite') || (style && style.sources && style.sources['composite'])) {
        if (!map.getLayer('3d-buildings')) {
          const layers = style.layers || []
          let labelLayerId: string | null = null
          for (const l of layers) {
            if (l.type === 'symbol' && l.layout && l.layout['text-field']) {
              labelLayerId = l.id
              break
            }
          }

          map.addLayer(
            {
              id: '3d-buildings',
              source: 'composite',
              'source-layer': 'building',
              filter: ['==', 'extrude', 'true'],
              type: 'fill-extrusion',
              minzoom: 15,
              paint: {
                'fill-extrusion-color': '#aaa',
                'fill-extrusion-height': ['get', 'height'],
                'fill-extrusion-base': ['get', 'min_height'],
                'fill-extrusion-opacity': 0.6,
              },
            },
            labelLayerId || undefined,
          )
        }
      } else {
        console.warn('Composite source not found; skipping 3D buildings layer')
      }
    } catch (e) {
      console.warn('Failed to add 3D buildings layer', e)
    }
    // Add terrain (raster-dem) so mountains are visible when pitched.
    // Uses Mapbox Terrain-RGB tileset; requires a valid Mapbox token.
    try {
      const demSourceId = 'mapbox-dem'
      if (!map.getSource(demSourceId)) {
        map.addSource(demSourceId, {
          type: 'raster-dem',
          url: 'mapbox://mapbox.terrain-rgb',
          tileSize: 512,
        } as any)

        // Apply terrain with slight exaggeration for visibility
        // (set exaggeration to 1 for true scale)
        map.setTerrain({ source: demSourceId, exaggeration: 1.5 })
      }

      // Optional: add a sky layer for better depth perception
      if (!map.getLayer('sky')) {
        map.addLayer({
          id: 'sky',
          type: 'sky',
          paint: {
            'sky-type': 'atmosphere',
            'sky-atmosphere-sun': [0.0, 0.0],
            'sky-atmosphere-sun-intensity': 15,
          },
        } as any)
      }
    } catch (e) {
      console.warn('Failed to enable terrain/sky', e)
    }
  }

  const disable3D = (map: mapboxgl.Map) => {
    map.easeTo({ pitch: 0, bearing: 0, duration: 800 })
    if (map.getLayer && map.getLayer('3d-buildings')) {
      try {
        map.removeLayer('3d-buildings')
      } catch (e) {
        // ignore
      }
    }
    // Remove terrain and sky if present
    try {
      if (map.getTerrain && map.getTerrain()) {
        map.setTerrain(null)
      }
    } catch (e) {
      // ignore
    }

    try {
      if (map.getLayer && map.getLayer('sky')) {
        map.removeLayer('sky')
      }
    } catch (e) {
      // ignore
    }

    try {
      if (map.getSource && map.getSource('mapbox-dem')) {
        map.removeSource('mapbox-dem')
      }
    } catch (e) {
      // ignore
    }
  }

  // Fetch points within the selected epoch window and draw a path on the map.
  const fetchAndDrawPath = async (firstTime: number, lastTime: number) => {
    const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000'
    const url = `${apiBaseUrl}/gpsdata?timeFirst=${firstTime}&timeLast=${lastTime}`
    try {
      setLastRequestUrl(url)
      setLastFetchError(null)
      const res = await fetch(url)
      setLastResponseRaw(null)
      if (!res.ok) {
        const txt = await res.text().catch(() => '')
        setLastFetchError(`HTTP ${res.status} ${res.statusText} ${txt}`)
        console.warn('Failed to fetch points', res.status)
        return
      }
      const data = await res.json()
      setLastResponseRaw(data)

      // data expected to be an object with numeric keys mapping to { latitude, longitude, epoch }
      let points: Array<{ lat: number; lon: number; epoch: number }> = Object.values(data)
        .map((p: any) => ({ lat: Number(p.latitude), lon: Number(p.longitude), epoch: Number(p.epoch) }))
        .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon) && Number.isFinite(p.epoch))
        .sort((a, b) => a.epoch - b.epoch)

      if (points.length === 0) {
        console.info('No valid points returned from API')
        return
      }
      // Detect if backend sent latitude/longitude swapped (common mistake).
      // Latitude must be between -90 and 90. Longitude between -180 and 180.
      const sample = points[0]
      const latLooksInvalid = Math.abs(sample.lat) > 90 && Math.abs(sample.lon) <= 90
      if (latLooksInvalid) {
        console.warn('Detected latitude/longitude likely swapped in API response — swapping them client-side')
        setSwapDetected(true)
        points = points.map((p) => ({ lat: p.lon, lon: p.lat, epoch: p.epoch }))
      } else {
        setSwapDetected(false)
      }

      const coords = points.map((p) => [p.lon, p.lat])

      console.debug('Plotting', points.length, 'points. Sample coords:', coords.slice(0, 5))

      const map = mapRef.current
      if (!map) return

      const pointFeatures = points.map((p) => ({
        type: 'Feature',
        properties: { epoch: p.epoch },
        geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
      }))

      const geojson = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: coords,
            },
          },
          ...pointFeatures,
        ],
      }

      // Add or update the source
      if (map.getSource('path')) {
        ;(map.getSource('path') as mapboxgl.GeoJSONSource).setData(geojson as any)
      } else {
        map.addSource('path', { type: 'geojson', data: geojson } as any)
        map.addLayer({
          id: 'path-line',
          type: 'line',
          source: 'path',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': '#39FF14', 'line-width': 10 },
        } as any)

        // optional: show points as circles
        map.addLayer({
          id: 'path-points',
          type: 'circle',
          source: 'path',
          paint: { 'circle-radius': 5, 'circle-color': '#ffd166' },
          filter: ['==', ['geometry-type'], 'Point'],
        } as any)
      }

      // If there are points, optionally fit bounds to them
      if (coords.length > 0) {
        const lons = coords.map((c) => c[0])
        const lats = coords.map((c) => c[1])
        const sw: [number, number] = [Math.min(...lons), Math.min(...lats)]
        const ne: [number, number] = [Math.max(...lons), Math.max(...lats)]
        const bounds = new mapboxgl.LngLatBounds(sw, ne)
        try {
          map.fitBounds(bounds, { padding: 50, maxZoom: 15 })
        } catch (e) {
          // ignore
        }
      }
    } catch (e: any) {
      const msg = e?.message || String(e)
      setLastFetchError(msg)
      console.warn('Error fetching/drawing path', e)
    }
  }

  // Debounce fetching when the sliders change
  useEffect(() => {
    if (!mapLoaded) return
    const id = setTimeout(() => {
      fetchAndDrawPath(startEpoch, endEpoch)
    }, 500)
    return () => clearTimeout(id)
  }, [startEpoch, endEpoch, mapLoaded])

  return (
    <div className="bg-slate-900 min-h-screen w-screen flex items-center justify-center p-6">
      <div className="w-full max-w-6xl">
        <div className="relative w-3/4 mx-auto h-[70vh] max-h-[80vh] shadow-2xl rounded-2xl overflow-hidden border border-white/10 bg-black/5">
          {/* Map fills the card and will be clipped by rounded corners */}
          <div id="map-container" ref={mapContainerRef} className="absolute inset-0 w-full h-full" />

          {/* Small title/label overlay */}
          <div className="absolute top-4 left-4 bg-white/85 text-black/90 px-3 py-1 rounded-md text-sm font-semibold shadow-sm">
            APRS Map
          </div>

          {/* Attribution / hint */}
          <div className="absolute bottom-3 right-3 bg-black/50 text-white text-xs px-2 py-1 rounded">
            Mapbox · adover06
          </div>
        </div>
        {/* Controls bar */}
        <div className="mt-4 flex justify-center">
          <button
            className={`px-4 py-2 rounded-md font-medium shadow ${is3D ? 'bg-amber-400 text-black' : 'bg-white text-black'}`}
            onClick={() => {
              const map = mapRef.current
              if (!map) return
              if (!is3D) {
                enable3D(map)
                setIs3D(true)
              } else {
                disable3D(map)
                setIs3D(false)
              }
            }}
            disabled={!mapLoaded}
            aria-pressed={is3D}
          >
            {is3D ? 'Disable 3D view' : 'Enable 3D view'}
          </button>
        </div>
        {/* Time range sliders (two-week window) */}
        <div className="mt-6 bg-white/5 p-4 rounded-md shadow-inner text-sm text-white/90">
          <div className="mb-2 font-semibold">Select time range (2 weeks)</div>
          <div className="flex gap-4 items-center mb-2">
            <div className="w-1/2">
              <label className="block text-xs text-gray-200">Start</label>
              <input
                type="range"
                min={defaultStart}
                max={defaultEnd}
                value={startEpoch}
                onChange={(e) => {
                  const v = Number(e.target.value)
                  if (v > endEpoch) {
                    setStartEpoch(endEpoch)
                  } else {
                    setStartEpoch(v)
                  }
                }}
                className="w-full"
              />
              <div className="text-xs mt-1">{new Date(startEpoch * 1000).toLocaleString()}</div>
            </div>
            <div className="w-1/2">
              <label className="block text-xs text-gray-200">End</label>
              <input
                type="range"
                min={defaultStart}
                max={defaultEnd}
                value={endEpoch}
                onChange={(e) => {
                  const v = Number(e.target.value)
                  if (v < startEpoch) {
                    setEndEpoch(startEpoch)
                  } else {
                    setEndEpoch(v)
                  }
                }}
                className="w-full"
              />
              <div className="text-xs mt-1">{new Date(endEpoch * 1000).toLocaleString()}</div>
            </div>
          </div>
          <div className="flex justify-center">
            <button
              className="px-3 py-1 rounded bg-amber-400 text-black font-medium"
              onClick={() => fetchAndDrawPath(startEpoch, endEpoch)}
              disabled={!mapLoaded}
            >
              Load points
            </button>
          </div>
        </div>
          {/* Temporary debug/test panel showing last fetch info */}
          <div className="mt-4 p-3 bg-white/6 rounded-md text-xs text-white/90">
            <div className="font-medium mb-2">Debug / Last fetch</div>
            <div className="mb-1"><strong>Request URL:</strong> <span className="break-all">{lastRequestUrl ?? '-'}</span></div>
            <div className="mb-1"><strong>Last error:</strong> {lastFetchError ?? 'none'}</div>
            <div className="mb-1"><strong>Swap detected:</strong> {swapDetected ? 'yes' : 'no'}</div>
            <div className="mt-2">
              <details className="text-xs text-gray-200">
                <summary className="cursor-pointer">Raw JSON response</summary>
                <pre className="whitespace-pre-wrap mt-2 text-[11px] text-gray-100">{lastResponseRaw ? JSON.stringify(lastResponseRaw, null, 2) : '—'}</pre>
              </details>
            </div>
          </div>
      </div>
    </div>
  )
}


export default App