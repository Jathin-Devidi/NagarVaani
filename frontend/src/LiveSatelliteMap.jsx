import { useEffect, useRef, useState } from 'react'

const DEFAULT_CENTER = [17.4948, 78.3996] // KPHB, Hyderabad
const SEVERITY_COLOR = {
  urgent: '#dc2626',
  high: '#ea580c',
  medium: '#ca8a04',
  low: '#16a34a',
}

const LEAFLET_CSS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'
const LEAFLET_JS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'

let leafletPromise = null

function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L)
  if (leafletPromise) return leafletPromise

  leafletPromise = new Promise((resolve, reject) => {
    if (!document.querySelector('link[data-nv-leaflet="true"]')) {
      const link = document.createElement('link')
      link.rel = 'stylesheet'
      link.href = LEAFLET_CSS
      link.dataset.nvLeaflet = 'true'
      document.head.appendChild(link)
    }

    const script = document.createElement('script')
    script.src = LEAFLET_JS
    script.async = true
    script.onload = () => {
      if (window.L) resolve(window.L)
      else reject(new Error('Map library failed to initialize.'))
    }
    script.onerror = () => {
      leafletPromise = null
      reject(new Error('Could not load map library. Check your internet connection.'))
    }
    document.head.appendChild(script)
  })

  return leafletPromise
}

export default function LiveSatelliteMap({
  address = '',
  coords = null,
  clusters = [],
  onSelectLocation,
  height = 320,
  title = 'Live Satellite Map',
  compact = false,
}) {
  const [query, setQuery] = useState(address)
  const [mapType, setMapType] = useState('satellite')
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)
  const [liveCoords, setLiveCoords] = useState(null)

  const containerRef = useRef(null)
  const mapRef = useRef(null)
  const layersRef = useRef({})
  const searchMarkerRef = useRef(null)
  const clusterLayerRef = useRef(null)
  const liveLocationLayerRef = useRef(null)

  useEffect(() => {
    if (address && address !== query) {
      setQuery(address)
    }
  }, [address])

  // Initialize Leaflet map with key-free Esri Satellite + OSM Street layers
  useEffect(() => {
    if (!containerRef.current) return
    let cancelled = false

    loadLeaflet()
      .then((L) => {
        if (cancelled || !containerRef.current || mapRef.current) return

        const center = coords ? [coords.lat, coords.lng] : DEFAULT_CENTER
        const map = L.map(containerRef.current, {
          center,
          zoom: coords ? 18 : 15,
        })

        const satellite = L.tileLayer(
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
          { maxZoom: 19, attribution: 'Tiles © Esri' }
        )
        const labels = L.tileLayer(
          'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
          { maxZoom: 19 }
        )
        const street = L.tileLayer(
          'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
          { maxZoom: 19, attribution: '© OpenStreetMap contributors' }
        )

        satellite.addTo(map)
        layersRef.current = { satellite, labels, street }
        clusterLayerRef.current = L.layerGroup().addTo(map)
        liveLocationLayerRef.current = L.layerGroup().addTo(map)
        mapRef.current = map
        setReady(true)

        if (navigator.geolocation) {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              setLiveCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude })
            },
            () => {}
          )
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e.message || 'Failed to load map.')
      })

    return () => {
      cancelled = true
      if (mapRef.current) {
        mapRef.current.remove()
        mapRef.current = null
        searchMarkerRef.current = null
        clusterLayerRef.current = null
        liveLocationLayerRef.current = null
        setReady(false)
      }
    }
  }, [])

  // Switch between satellite, hybrid, and street layers
  useEffect(() => {
    const map = mapRef.current
    const { satellite, labels, street } = layersRef.current
    if (!ready || !map || !satellite) return

    if (map.hasLayer(satellite)) map.removeLayer(satellite)
    if (map.hasLayer(labels)) map.removeLayer(labels)
    if (map.hasLayer(street)) map.removeLayer(street)

    if (mapType === 'satellite') {
      satellite.addTo(map)
    } else if (mapType === 'hybrid') {
      satellite.addTo(map)
      labels.addTo(map)
    } else {
      street.addTo(map)
    }
  }, [mapType, ready])

  // Point live GPS location (or captured coords) on the map with a pulsing live-location pin
  useEffect(() => {
    const L = window.L
    const active = coords || liveCoords
    if (!ready || !mapRef.current || !liveLocationLayerRef.current || !active || !L) return

    liveLocationLayerRef.current.clearLayers()
    const pos = [active.lat, active.lng]
    const liveIcon = L.divIcon({
      className: 'nagarvaani-live-gps',
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      html: `<div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
        <span style="position:absolute;width:26px;height:26px;border-radius:9999px;background:rgba(37,99,235,0.28);border:1.5px solid rgba(37,99,235,0.5);"></span>
        <span style="position:relative;width:13px;height:13px;border-radius:9999px;background:#2563eb;border:2.5px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.4);"></span>
      </div>`,
    })
    const liveMarker = L.marker(pos, { icon: liveIcon })
    liveMarker.bindTooltip('Your Live Location', { direction: 'top' })
    liveMarker.bindPopup(
      `<div style="font-family:sans-serif;font-size:12px;">
        <strong>Your Live Location</strong><br/>
        ${active.lat.toFixed(5)}, ${active.lng.toFixed(5)}
      </div>`
    )
    liveMarker.addTo(liveLocationLayerRef.current)

    if (coords) {
      mapRef.current.setView(pos, 17)
    }
  }, [coords, liveCoords, ready])

  const locateMe = () => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported in this browser.')
      return
    }
    setStatus('Locating your live GPS position…')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude }
        setLiveCoords(next)
        setStatus(`Live location: ${next.lat.toFixed(5)}, ${next.lng.toFixed(5)}`)
        if (mapRef.current) mapRef.current.setView([next.lat, next.lng], 17)
        onSelectLocation?.(next)
      },
      () => setError('Location permission denied. Allow location access to point your live position.')
    )
  }

  // Render red numbered circle markers at exact issue/cluster locations
  useEffect(() => {
    const L = window.L
    if (!ready || !clusterLayerRef.current || !L) return
    clusterLayerRef.current.clearLayers()

    const pins = clusters.filter((c) => c.lat !== null && c.lng !== null && c.lat !== undefined && c.lng !== undefined)
    pins.forEach((c) => {
      const count = c.report_count ?? c.reports ?? c.case_ids?.length ?? c.families ?? 1
      const size = Math.min(26 + Math.max(String(count).length - 1, 0) * 6 + Math.min(count * 2, 12), 44)
      const isVerified = c.status === 'verified'
      const bg = isVerified ? '#16a34a' : '#dc2626'
      const border = isVerified ? '#bbf7d0' : '#fecaca'
      const locLabel = c.ward_name || c.location_text || 'Location'

      const icon = L.divIcon({
        className: 'nagarvaani-count-pin',
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
        html: `<div style="display:flex;flex-direction:column;align-items:center;pointer-events:auto;">
          <div style="
            width:${size}px;
            height:${size}px;
            border-radius:9999px;
            background:${bg};
            border:2.5px solid #ffffff;
            box-shadow:0 0 0 2px ${border}, 0 4px 10px rgba(0,0,0,0.35);
            color:#ffffff;
            font-family:system-ui,sans-serif;
            font-weight:800;
            font-size:${size > 34 ? 13 : 12}px;
            display:flex;
            align-items:center;
            justify-content:center;
            line-height:1;
          ">${count}</div>
          <span style="
            margin-top:2px;
            padding:1px 6px;
            border-radius:9999px;
            background:rgba(255,255,255,0.92);
            color:#1c1917;
            font-family:system-ui,sans-serif;
            font-size:10px;
            font-weight:700;
            white-space:nowrap;
            box-shadow:0 1px 3px rgba(0,0,0,0.25);
          ">${locLabel} · ${count}</span>
        </div>`,
      })

      const marker = L.marker([c.lat, c.lng], { icon })
      marker.bindTooltip(`${locLabel}: ${count} ${count === 1 ? 'issue' : 'issues'} raised`, { direction: 'top' })
      marker.bindPopup(
        `<div style="font-family:sans-serif;font-size:13px;line-height:1.4;">
          <strong>${c.location_text || c.ward_name || 'Location not given'}</strong><br/>
          ${String(c.issue_type || '').replaceAll('_', ' ')}<br/>
          <b>${count}</b> ${count === 1 ? 'issue' : 'issues'} raised at this location<br/>
          Urgency: <b>${c.severity}</b> · Status: <b>${c.status}</b>
        </div>`
      )
      marker.addTo(clusterLayerRef.current)
    })

    if (pins.length > 0 && !coords && !searchMarkerRef.current && mapRef.current) {
      const bounds = L.latLngBounds(pins.map((p) => [p.lat, p.lng]))
      mapRef.current.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 })
    }
  }, [clusters, ready, coords])

  const geocodeAddress = async (addr) => {
    const trimmed = (addr || '').trim()
    const L = window.L
    if (!trimmed || !ready || !mapRef.current || !L) return

    setError('')
    setStatus('Searching satellite view…')

    const HYD_LANDMARKS = [
      ['ameerpet', 17.4375, 78.4483, 'Ameerpet Metro Station, Hyderabad'],
      ['kphb', 17.4948, 78.3996, 'KPHB Colony, Kukatpally, Hyderabad'],
      ['kukatpally', 17.4849, 78.4138, 'Kukatpally, Hyderabad'],
      ['madhapur', 17.4486, 78.3908, 'Madhapur, Serilingampally, Hyderabad'],
      ['kondapur', 17.4622, 78.3568, 'Kondapur, Serilingampally, Hyderabad'],
      ['gachibowli', 17.4401, 78.3489, 'Gachibowli, Hyderabad'],
      ['jubilee hills', 17.4311, 78.4112, 'Jubilee Hills, Khairatabad, Hyderabad'],
      ['banjara hills', 17.4156, 78.4347, 'Banjara Hills, Khairatabad, Hyderabad'],
      ['secunderabad', 17.4399, 78.4983, 'Secunderabad, Hyderabad'],
      ['paradise', 17.4435, 78.4972, 'Paradise Circle, Secunderabad'],
      ['charminar', 17.3616, 78.4747, 'Charminar, Hyderabad'],
      ['l.b. nagar', 17.3457, 78.5522, 'L.B. Nagar, Hyderabad'],
      ['lb nagar', 17.3457, 78.5522, 'L.B. Nagar, Hyderabad'],
      ['miyapur', 17.4968, 78.3614, 'Miyapur, Serilingampally, Hyderabad'],
      ['hitec', 17.4435, 78.3772, 'HITEC City, Madhapur, Hyderabad'],
      ['begumpet', 17.4447, 78.4664, 'Begumpet, Secunderabad, Hyderabad'],
      ['khairatabad', 17.4126, 78.4612, 'Khairatabad, Hyderabad'],
      ['nanakramguda', 17.4167, 78.3414, 'Nanakramguda, Ward 105 Gachibowli, Hyderabad'],
      ['khajaguda', 17.4184, 78.3712, 'Khajaguda, Ward 105 Gachibowli, Hyderabad'],
      ['tarnaka', 17.4282, 78.5326, 'Tarnaka, Secunderabad'],
      ['uppal', 17.4058, 78.5591, 'Uppal, Hyderabad'],
      ['dilsukhnagar', 17.3688, 78.5247, 'Dilsukhnagar, Hyderabad'],
      ['mehdipatnam', 17.395, 78.4312, 'Mehdipatnam, Hyderabad'],
      ['tolichowki', 17.3991, 78.4139, 'Tolichowki, Hyderabad'],
    ]

    let found = null
    try {
      // Tier 1: Photon OSM fuzzy search (handles metro stations, landmarks, streets)
      const pRes = await fetch(
        `https://photon.komoot.io/api/?q=${encodeURIComponent(trimmed)}&lat=17.44&lon=78.45&limit=1`
      )
      if (pRes.ok) {
        const pData = await pRes.json()
        const feat = pData?.features?.[0]
        if (feat?.geometry?.coordinates?.length >= 2) {
          const props = feat.properties || {}
          const label = [props.name, props.street, props.city || props.district, props.state]
            .filter(Boolean)
            .join(', ')
          found = {
            lat: feat.geometry.coordinates[1],
            lng: feat.geometry.coordinates[0],
            formatted: label || trimmed,
          }
        }
      }
    } catch {
      // fall through to Tier 2
    }

    if (!found) {
      for (const candidate of [trimmed, `${trimmed}, Hyderabad, India`]) {
        try {
          const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(candidate)}`
          const res = await fetch(url, { headers: { Accept: 'application/json' } })
          if (res.ok) {
            const data = await res.json()
            if (Array.isArray(data) && data.length > 0) {
              found = {
                lat: parseFloat(data[0].lat),
                lng: parseFloat(data[0].lon),
                formatted: data[0].display_name,
              }
              break
            }
          }
        } catch {
          // try next
        }
      }
    }

    if (!found) {
      const low = trimmed.toLowerCase()
      const hit = HYD_LANDMARKS.find(([kw]) => low.includes(kw))
      if (hit) {
        found = { lat: hit[1], lng: hit[2], formatted: hit[3] }
      }
    }

    if (found) {
      const pos = [found.lat, found.lng]
      mapRef.current.setView(pos, 17)
      const searchIcon = L.divIcon({
        className: 'nagarvaani-search-pin',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        html: `<div style="width:24px;height:24px;border-radius:9999px;background:#ea580c;border:3px solid #ffffff;box-shadow:0 3px 10px rgba(0,0,0,0.4);"></div>`,
      })
      if (!searchMarkerRef.current) {
        searchMarkerRef.current = L.marker(pos, { icon: searchIcon }).addTo(mapRef.current)
      } else {
        searchMarkerRef.current.setLatLng(pos)
      }
      searchMarkerRef.current.bindPopup(found.formatted).openPopup()

      setStatus(`Showing: ${found.formatted}`)
      onSelectLocation?.({ lat: found.lat, lng: found.lng, formattedAddress: found.formatted })
    } else {
      setStatus('')
      setError('Could not find that address. Try adding a nearby landmark or area name.')
    }
  }

  // Auto-geocode with debounce as the user types an address
  useEffect(() => {
    if (!ready || !query || query.trim().length < 4) return
    const timer = setTimeout(() => {
      geocodeAddress(query)
    }, 800)
    return () => clearTimeout(timer)
  }, [query, ready])

  return (
    <section
      className={
        compact
          ? 'space-y-2'
          : 'space-y-3 rounded-2xl border border-orange-100 bg-white p-4 shadow-xs'
      }
    >
      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold uppercase tracking-wide text-orange-700">{title}</p>
          <div className="flex gap-1">
            {['satellite', 'hybrid', 'street'].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setMapType(t)}
                className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${
                  mapType === t
                    ? 'bg-orange-600 text-white'
                    : 'border border-orange-200 text-stone-700 hover:border-orange-400'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
      )}

      {!compact && (
        <div className="flex gap-2">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                geocodeAddress(query)
              }
            }}
            placeholder="Type address or landmark (e.g. KPHB metro pillar 1156)"
            className="w-full rounded-xl border border-orange-200 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => geocodeAddress(query)}
            disabled={!ready || !query.trim()}
            className="shrink-0 rounded-xl bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50"
          >
            Find
          </button>
        </div>
      )}

      {status && <p className="text-xs text-stone-600">{status}</p>}
      {error && <p className="text-xs font-medium text-red-600">{error}</p>}

      <div className="relative overflow-hidden rounded-xl border border-orange-100 bg-orange-50">
        <div
          ref={containerRef}
          style={{ height, width: '100%' }}
        />
        <button
          type="button"
          onClick={locateMe}
          title="Point my live location on map"
          className="absolute bottom-3 right-3 z-[400] flex items-center gap-1.5 rounded-full border border-orange-200 bg-white/95 px-3 py-1.5 text-xs font-semibold text-stone-800 shadow-md backdrop-blur hover:bg-orange-50"
        >
          <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />
          Locate me
        </button>
      </div>
    </section>
  )
}
