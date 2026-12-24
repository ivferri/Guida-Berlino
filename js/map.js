let map = null;
let poiMarkers = [];
let mapStopMarkers = [];
let itineraryRouteLine = null;
let userMarker = null;
let gpsCircle = null;
let gpsWatchId = null;

function initializeMap(pois = [], mapSettings = {}, mapStops = []) {
  if (typeof L === 'undefined') {
    updateGPSStatus('Cartografia non disponibile: controlla la connessione.');
    return;
  }
  const centerLat = Number(mapSettings.centerLat);
  const centerLng = Number(mapSettings.centerLng);
  const zoom = Number(mapSettings.zoom);
  const center = Number.isFinite(centerLat) && Number.isFinite(centerLng)
    ? [centerLat, centerLng] : [52.5200, 13.4050];

  if (!map) {
    map = L.map('map').setView(center, Number.isFinite(zoom) ? zoom : 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors', maxZoom: 19
    }).addTo(map);
  }
  poiMarkers.forEach(marker => map.removeLayer(marker));
  mapStopMarkers.forEach(marker => map.removeLayer(marker));
  if (itineraryRouteLine) map.removeLayer(itineraryRouteLine);
  itineraryRouteLine = null;
  poiMarkers = [];
  mapStopMarkers = [];
  const validPOIs = [];
  (Array.isArray(pois) ? pois : []).forEach((poi, poiIndex) => {
    const lat = Number(poi.lat);
    const lng = Number(poi.lng);
    const hasCoordinates = poi.lat !== null && poi.lat !== '' &&
      poi.lng !== null && poi.lng !== '' &&
      Number.isFinite(lat) && Number.isFinite(lng) &&
      lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
    if (!hasCoordinates) return;

    validPOIs.push([lat, lng]);
    const marker = L.marker([lat, lng]).addTo(map);
    marker.bindTooltip(escapeHTML(poi.name || 'Apri scheda'));
    marker.on('click', () => {
      if (typeof openPOI === 'function') openPOI(poiIndex);
    });
    poiMarkers.push(marker);
  });

  const routeToggle = document.getElementById('showItineraryRoute');
  if (validPOIs.length > 1 && routeToggle && routeToggle.checked) {
    itineraryRouteLine = L.polyline(validPOIs, {
      color: '#b58a52',
      weight: 3,
      opacity: 0.78,
      dashArray: '7 9',
      lineCap: 'round',
      lineJoin: 'round'
    }).addTo(map);
    itineraryRouteLine.bringToBack();
  }
  if (routeToggle) {
    routeToggle.onchange = () => {
      if (!map) return;
      if (itineraryRouteLine) {
        map.removeLayer(itineraryRouteLine);
        itineraryRouteLine = null;
      }
      if (routeToggle.checked && validPOIs.length > 1) {
        itineraryRouteLine = L.polyline(validPOIs, {
          color: '#b58a52',
          weight: 3,
          opacity: 0.78,
          dashArray: '7 9',
          lineCap: 'round',
          lineJoin: 'round'
        }).addTo(map);
        itineraryRouteLine.bringToBack();
      }
    };
  }

  const validMapStops = [];
  (Array.isArray(mapStops) ? mapStops : []).forEach(stop => {
    const lat = Number(stop.lat);
    const lng = Number(stop.lng);
    const hasCoordinates = stop.lat !== null && stop.lat !== '' &&
      stop.lng !== null && stop.lng !== '' &&
      Number.isFinite(lat) && Number.isFinite(lng) &&
      lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
    if (!hasCoordinates) return;

    validMapStops.push([lat, lng]);
    const isLunch = stop.type === 'lunch';
    const isMarket = stop.type === 'market';
    const marker = L.circleMarker([lat, lng], {
      radius: isLunch ? 9 : (isMarket ? 10 : 7),
      color: '#ffffff',
      weight: 2,
      fillColor: isLunch ? '#b58a52' : (isMarket ? '#2f806d' : '#64748b'),
      fillOpacity: 1
    }).addTo(map);
    marker.bindTooltip(escapeHTML(stop.name || 'Tappa senza scheda'));
    if (isLunch || isMarket) {
      const mapsLink = stop.mapsUrl
        ? '<a href="' + escapeHTML(stop.mapsUrl) + '" target="_blank" rel="noopener noreferrer">Apri in Google Maps</a>'
        : '';
      const websiteLink = stop.website
        ? '<br><a href="' + escapeHTML(stop.website) + '" target="_blank" rel="noopener noreferrer">Sito del ristorante</a>'
        : '';
      marker.bindPopup('<strong>' + escapeHTML(stop.name || (isMarket ? 'Mercato' : 'Ristorante')) + '</strong><br>' +
        escapeHTML(stop.address || '') + '<br>' + mapsLink + websiteLink);
    }
    mapStopMarkers.push(marker);
  });

  const allMapPoints = validPOIs.concat(validMapStops);
  if (allMapPoints.length > 1) {
    const markerBounds = L.latLngBounds(allMapPoints);
    map.fitBounds(markerBounds, { padding: [30, 30], maxZoom: 16 });
  } else if (allMapPoints.length === 1) {
    map.setView(allMapPoints[0], 15);
  } else {
    map.setView(center, Number.isFinite(zoom) ? zoom : 13);
  }
  const treasureToggle = document.getElementById('showTreasureMarkers');
  if (treasureToggle) treasureToggle.checked = treasureMarkersVisible;
  refreshMapSize();
}

function refreshMapSize() {
  if (map) setTimeout(() => map.invalidateSize(), 150);
}

function startGPS() {
  if (!map) {
    updateGPSStatus('Apri prima un itinerario per attivare la mappa.');
    return;
  }
  if (!navigator.geolocation) {
    updateGPSStatus('Localizzazione non supportata dal dispositivo.');
    return;
  }
  if (gpsWatchId !== null) {
    updateGPSStatus('GPS già attivo.');
    return;
  }
  updateGPSStatus('Ricerca della posizione...');
  gpsWatchId = navigator.geolocation.watchPosition(position => {
    const latLng = [position.coords.latitude, position.coords.longitude];
    const accuracy = position.coords.accuracy;
    if (!userMarker) {
      userMarker = L.circleMarker(latLng, {
        radius: 9, color: '#ffffff', weight: 3, fillColor: '#2879e0', fillOpacity: 1
      }).addTo(map);
      gpsCircle = L.circle(latLng, {
        radius: accuracy, color: '#2879e0', fillOpacity: 0.08
      }).addTo(map);
    } else {
      userMarker.setLatLng(latLng);
      gpsCircle.setLatLng(latLng).setRadius(accuracy);
    }
    updateGPSStatus(`Posizione aggiornata · precisione ${Math.round(accuracy)} m`);
  }, error => {
    const messages = {
      1: 'Permesso di localizzazione negato.',
      2: 'Posizione non disponibile.',
      3: 'Tempo di attesa GPS scaduto.'
    };
    updateGPSStatus(messages[error.code] || 'Errore GPS.');
    stopGPS(false);
  }, { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 });
}

function stopGPS(updateStatus = true) {
  if (gpsWatchId !== null && navigator.geolocation) {
    navigator.geolocation.clearWatch(gpsWatchId);
    gpsWatchId = null;
  }
  if (updateStatus) updateGPSStatus('GPS fermato.');
}

function updateGPSStatus(message) {
  const element = document.getElementById('gpsStatus');
  if (element) element.textContent = message;
}

