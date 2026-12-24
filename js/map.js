let map = null;
let poiMarkers = [];
let mapStopMarkers = [];
let itineraryRouteLine = null;
let itineraryRouteRequestId = 0;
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

  const routeMode = document.getElementById('itineraryRouteMode');
  const routeStatus = document.getElementById('itineraryRouteStatus');
  const routeRequestId = ++itineraryRouteRequestId;
  if (routeMode) {
    routeMode.onchange = () => {
      const mode = routeMode.value;
      itineraryRouteRequestId++;
      if (itineraryRouteLine) {
        map.removeLayer(itineraryRouteLine);
        itineraryRouteLine = null;
      }
      if (routeStatus) routeStatus.textContent = '';
      if (mode === 'schematic' && validPOIs.length > 1) {
        itineraryRouteLine = L.polyline(validPOIs, {
          color: '#b58a52', weight: 3, opacity: 0.78,
          dashArray: '7 9', lineCap: 'round', lineJoin: 'round'
        }).addTo(map);
        itineraryRouteLine.bringToBack();
      } else if (mode === 'streets' && validPOIs.length > 1) {
        drawPedestrianRoute(validPOIs, routeStatus);
      }
    };
    if (routeMode.value === 'schematic' && validPOIs.length > 1) {
      itineraryRouteLine = L.polyline(validPOIs, {
        color: '#b58a52', weight: 3, opacity: 0.78,
        dashArray: '7 9', lineCap: 'round', lineJoin: 'round'
      }).addTo(map);
      itineraryRouteLine.bringToBack();
    } else if (routeMode.value === 'streets' && validPOIs.length > 1) {
      drawPedestrianRoute(validPOIs, routeStatus, routeRequestId);
    }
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


function decodeValhallaPolyline(encoded) {
  let index = 0, lat = 0, lng = 0;
  const points = [];
  while (index < encoded.length) {
    let result = 0, shift = 0, byte;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    lat += (result & 1) ? ~(result >> 1) : (result >> 1);

    result = 0; shift = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    lng += (result & 1) ? ~(result >> 1) : (result >> 1);
    points.push([lat / 1e6, lng / 1e6]);
  }
  return points;
}

async function drawPedestrianRoute(points, statusElement, requestId = itineraryRouteRequestId) {
  if (!map || points.length < 2) return;
  if (statusElement) statusElement.textContent = 'Calcolo del percorso pedonale…';

  const locations = [];
  points.forEach(point => {
    const previous = locations[locations.length - 1];
    if (!previous || Math.abs(previous.lat - point[0]) > 0.000001 ||
        Math.abs(previous.lon - point[1]) > 0.000001) {
      locations.push({ lat: point[0], lon: point[1], type: 'break' });
    }
  });
  if (locations.length < 2) {
    if (statusElement) statusElement.textContent = 'Non ci sono abbastanza tappe distinte per calcolare il percorso.';
    return;
  }

  // Il server pubblico Valhalla accetta al massimo 10 posizioni per richiesta.
  // I segmenti successivi ripartono dall'ultima posizione del segmento precedente.
  const maxLocationsPerRequest = 10;
  const locationChunks = [];
  for (let start = 0; start < locations.length - 1; start += maxLocationsPerRequest - 1) {
    locationChunks.push(locations.slice(start, Math.min(start + maxLocationsPerRequest, locations.length)));
  }

  try {
    const routeResults = await Promise.all(locationChunks.map(async chunk => {
      const response = await fetch('https://valhalla1.openstreetmap.de/route', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Client-Id': 'Guida-Berlino'
        },
        body: JSON.stringify({
          locations: chunk,
          costing: 'pedestrian',
          costing_options: { pedestrian: { walking_speed: 3.5 } },
          units: 'kilometers',
          shape_format: 'polyline6',
          directions_options: { units: 'kilometers' }
        })
      });

      const responseText = await response.text();
      let data = null;
      try { data = responseText ? JSON.parse(responseText) : null; } catch (_) {}
      if (!response.ok) {
        const detail = data && (data.error || data.message)
          ? (data.error || data.message)
          : responseText.slice(0, 240);
        const errorCode = data && data.error_code ? ' · codice ' + data.error_code : '';
        throw new Error('HTTP ' + response.status + errorCode + (detail ? ': ' + detail : ''));
      }
      if (!data) throw new Error('Il servizio ha restituito una risposta vuota o non valida.');
      if (data.error || !data.trip || !Array.isArray(data.trip.legs)) {
        throw new Error(data.error || 'Il servizio non ha restituito un percorso valido.');
      }
      return data;
    }));

    if (requestId !== itineraryRouteRequestId || !map) return;

    const routePoints = [];
    routeResults.forEach(data => {
      data.trip.legs.forEach(leg => {
        const legPoints = typeof leg.shape === 'string' ? decodeValhallaPolyline(leg.shape) : [];
        legPoints.forEach(point => {
          const previous = routePoints[routePoints.length - 1];
          if (!previous || Math.abs(previous[0] - point[0]) > 0.000001 ||
              Math.abs(previous[1] - point[1]) > 0.000001) routePoints.push(point);
        });
      });
    });

    if (routePoints.length < 2) throw new Error('Il percorso restituito è incompleto.');
    if (requestId !== itineraryRouteRequestId || !map) return;
    if (itineraryRouteLine) map.removeLayer(itineraryRouteLine);
    itineraryRouteLine = L.polyline(routePoints, {
      color: '#2879e0',
      weight: 4,
      opacity: 0.88,
      lineCap: 'round',
      lineJoin: 'round'
    }).addTo(map);
    itineraryRouteLine.bringToBack();
    if (statusElement) statusElement.textContent =
      'Percorso pedonale indicativo calcolato su OpenStreetMap' +
      (locationChunks.length > 1 ? ' · ' + locationChunks.length + ' tratte concatenate.' : '.');
  } catch (error) {
    if (requestId !== itineraryRouteRequestId) return;
    if (statusElement) statusElement.textContent =
      'Non è stato possibile calcolare la traccia stradale. ' +
      'Puoi tornare alla versione schematica. (' + error.message + ')';
  }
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

