let itineraryDays = [];
let currentDay = null;
let currentPOI = null;
let currentPOIs = [];
let currentDayData = null;

document.addEventListener('DOMContentLoaded', loadItineraries);

async function loadItineraries() {
  const container = document.getElementById('days');
  try {
    const response = await fetch('data/itineraries.json');
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const data = await response.json();
    itineraryDays = Array.isArray(data.itineraries) ? data.itineraries : [];
    renderHome();
  } catch (error) {
    console.error('Errore caricamento itinerari:', error);
    container.innerHTML = '<p class="empty-state">Non è stato possibile caricare gli itinerari. Riprova quando la connessione è disponibile.</p>';
  }
}

function renderHome() {
  const container = document.getElementById('days');
  const enabledDays = itineraryDays.filter(day => day && day.enabled !== false);
  if (!enabledDays.length) {
    container.innerHTML = '<p class="empty-state">Gli itinerari non sono ancora disponibili.</p>';
    return;
  }
  container.innerHTML = enabledDays.map(day =>
    '<button type="button" class="day-card" onclick="openDay(' + Number(day.id) + ')">' +
      '<span class="day-date">' + escapeHTML(day.date || '') + '</span>' +
      '<span class="day-card-title">' + escapeHTML(day.title || ('Giorno ' + day.id)) + '</span>' +
      '<span class="day-card-description">' + escapeHTML(day.subtitle || day.description || 'Itinerario in preparazione') + '</span>' +
      '<span class="day-card-link">Esplora itinerario →</span>' +
    '</button>'
  ).join('');
}

async function openDay(id) {
  const day = itineraryDays.find(item => Number(item.id) === Number(id));
  if (!day) return;
  stopGPS();
  stopPOIAudio();
  try {
    const response = await fetch(day.dataFile);
    if (!response.ok) throw new Error('File itinerario non trovato: ' + day.dataFile);
    const data = await response.json();
    currentDay = day;
    currentDayData = data;
    currentPOIs = Array.isArray(data.pois)
      ? data.pois.filter(poi => poi && typeof poi === 'object' && !Array.isArray(poi))
      : [];
    if (Array.isArray(data.pois) && currentPOIs.length !== data.pois.length) {
      console.warn('Alcune tappe non valide sono state ignorate:', day.dataFile);
    }
    document.getElementById('home').hidden = true;
    document.getElementById('poiPage').hidden = true;
    document.getElementById('dayPage').hidden = false;
    document.getElementById('dayTitle').textContent = data.title || day.title || ('Giorno ' + day.id);
    document.getElementById('dayDescription').textContent = data.description || data.subtitle || day.description || day.subtitle || '';
    document.getElementById('gpsStatus').textContent = 'GPS non attivo';
    document.getElementById('offlineStatus').textContent = 'Scarica testi e audioguide per consultarli senza connessione.';
    renderDayIntroductions();
    renderTransportSegments();
    renderLunchMemo();
    renderPOIs();
    const treasurePanel = document.getElementById('treasureHuntPanel');
    if (treasurePanel) treasurePanel.hidden = true;
    if (typeof initializeMap === 'function') initializeMap(currentPOIs, data.map || {}, data.mapStops || []);

    window.scrollTo(0, 0);
  } catch (error) {
    console.error('Errore apertura itinerario:', error);
    alert('Non riesco a caricare questo itinerario. Verifica il file dati associato.');
  }
}


function renderDayIntroductions() {
  const section = document.getElementById('dayIntroductions');
  const container = document.getElementById('dayIntroductionList');
  if (!section || !container) return;
  const introductions = currentDayData && Array.isArray(currentDayData.introductions)
    ? currentDayData.introductions.filter(item => item && typeof item === 'object')
    : [];
  section.hidden = introductions.length === 0;
  container.innerHTML = introductions.map((item, index) =>
    '<article class="day-card day-introduction-card">' +
      '<span class="day-card-title">' + escapeHTML(item.title || 'Introduzione') + '</span>' +
      '<p class="day-card-description introduction-text">' + escapeHTML(item.text || item.audioText || '') + '</p>' +
      '<div class="introduction-audio-controls">' +
        '<button type="button" onclick="playDayIntroduction(' + index + ')">▶ Ascolta introduzione</button>' +
        '<button type="button" class="secondary-button" onclick="pauseDayIntroduction()">Pausa</button>' +
        '<button type="button" class="secondary-button" onclick="resumeDayIntroduction()">Riprendi</button>' +
        '<button type="button" class="secondary-button" onclick="stopDayIntroduction()">■ Ferma</button>' +
      '</div>' +
      '<p id="day-introduction-status-' + index + '" class="audio-status" aria-live="polite">Introduzione pronta</p>' +
    '</article>'
  ).join('');
}

function playDayIntroduction(index) {
  const audio = window.BerlinAudio;
  const introductions = currentDayData && Array.isArray(currentDayData.introductions) ? currentDayData.introductions : [];
  const item = introductions[index];
  if (!item) return;
  if (!audio || typeof audio.playFile !== 'function') {
    const status = document.getElementById('day-introduction-status-' + index);
    if (status) status.textContent = 'Motore audio non disponibile: aggiorna la guida e riprova.';
    return;
  }
  audio.statusTargetId = 'day-introduction-status-' + index;
  audio.playFile(item.audio || item.audioFile);
}
function pauseDayIntroduction() { if (window.BerlinAudio) window.BerlinAudio.pauseText(); }
function resumeDayIntroduction() { if (window.BerlinAudio) window.BerlinAudio.resumeText(); }
function stopDayIntroduction() { if (window.BerlinAudio) window.BerlinAudio.stop(); }

function renderTransportSegments() {
  const section = document.getElementById('transportSection');
  const container = document.getElementById('transportList');
  const segments = currentDayData && Array.isArray(currentDayData.transportSegments)
    ? currentDayData.transportSegments
    : [];
  if (!section || !container) return;
  section.hidden = segments.length === 0;
  container.innerHTML = segments.map((segment, index) => {
    const origin = segment.origin || '';
    const destination = segment.destination || '';
    const bvgWebsiteUrl = 'https://www.bvg.de/en/travel-information';
    const bvgAppUrl = 'intent://#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=de.eos.uptrade.android.fahrinfo.berlin;S.browser_fallback_url=' +
      encodeURIComponent(bvgWebsiteUrl) + ';end';
    const mapsUrl = 'https://www.google.com/maps/dir/?api=1&origin=' +
      encodeURIComponent(origin) + '&destination=' + encodeURIComponent(destination) +
      '&travelmode=transit';
    return '<article class="transport-card">' +
      '<div class="transport-card-heading"><span class="transport-step">' + (index + 1) + '</span>' +
      '<strong>' + escapeHTML(segment.label || 'Spostamento') + '</strong></div>' +
      '<div class="transport-endpoints"><div><span>DA</span><strong>' + escapeHTML(origin) +
      '</strong></div><div class="transport-arrow" aria-hidden="true">↓</div><div><span>A</span><strong>' +
      escapeHTML(destination) + '</strong></div></div>' +
      '<div class="transport-actions"><a class="transport-primary" href="' + escapeHTML(bvgAppUrl) +
      '">Apri app BVG Fahrinfo ↗</a>' +
      '<a class="transport-secondary" href="' + escapeHTML(mapsUrl) +
      '" target="_blank" rel="noopener noreferrer">Google Maps ↗</a></div></article>';
  }).join('');
}

function renderLunchMemo() {
  const section = document.getElementById("lunchMemo");
  const list = document.getElementById("lunchOptions");
  if (!section || !list) return;
  const options = currentDayData && Array.isArray(currentDayData.lunchOptions)
    ? currentDayData.lunchOptions.filter(item =>
        (typeof item === "string" && item.trim()) ||
        (item && typeof item === "object" && item.name)
      )
    : [];
  list.innerHTML = options.length
    ? options.map(item => {
        if (typeof item === "string") return "<li>" + escapeHTML(item) + "</li>";
        const mapsLink = item.mapsUrl
          ? '<a href="' + escapeHTML(item.mapsUrl) + '" target="_blank" rel="noopener noreferrer">Apri indirizzo in Google Maps</a>'
          : escapeHTML(item.address || "");
        const websiteLink = item.website
          ? '<a href="' + escapeHTML(item.website) + '" target="_blank" rel="noopener noreferrer">' + escapeHTML(item.websiteLabel || 'Sito web del ristorante') + '</a>'
          : "";
        const vendorList = Array.isArray(item.vendors) && item.vendors.length
          ? '<ul class="lunch-vendors">' + item.vendors.map(vendor =>
              '<li><strong>' + escapeHTML(vendor.name || '') + '</strong>' +
              (vendor.description ? '<span>' + escapeHTML(vendor.description) + '</span>' : '') +
              '</li>'
            ).join('') + '</ul>'
          : '';
        return '<li class="lunch-option"><strong>' + escapeHTML(item.name) + '</strong>' +
          (item.cuisine ? '<span class="lunch-cuisine"> · ' + escapeHTML(item.cuisine) + '</span>' : '') +
          (vendorList ? '<div class="lunch-vendor-intro">Esercenti presenti:</div>' + vendorList : '') +
          (item.address ? '<div>' + mapsLink + '</div>' : '') +
          (websiteLink ? '<div>' + websiteLink + '</div>' : '') +
          '</li>';
      }).join("")
    : "<li>Nessun posto aggiunto per ora.</li>";
  section.hidden = false;
}

function renderPOIs() {
  const container = document.getElementById('poiList');
  if (!currentPOIs.length) {
    container.innerHTML = '<p class="empty-state">Le tappe di questa giornata verranno aggiunte prossimamente.</p>';
    return;
  }
  let previousArea = '';
  let previousPeriod = '';
  container.innerHTML = currentPOIs.map((poi, index) => {
    const area = typeof poi.area === 'string' ? poi.area.trim() : '';
    const period = poi.period === 'afternoon' ? 'Pomeriggio' : 'Mattina';
    const periodHeading = period !== previousPeriod
      ? '<h2 class="poi-period-heading">' + period + '</h2>'
      : '';
    const areaHeading = area && area !== previousArea
      ? '<h3 class="poi-area-heading">' + escapeHTML(area) + '</h3>'
      : '';
    previousPeriod = period;
    previousArea = area;
    return periodHeading + areaHeading +
      '<article class="day-card poi-card">' +
        '<span class="day-card-title">' + escapeHTML(poi.name || 'Luogo') + '</span>' +
        '<span class="day-card-description">' + escapeHTML(poi.category || '') + '</span>' +
        '<button type="button" onclick="openPOI(' + index + ')">Apri scheda →</button>' +
      '</article>';
  }).join('');
}

function openPOI(index) {
  currentPOI = currentPOIs[index];
  if (!currentPOI) return;
  const poiAtOpen = currentPOI;
  stopPOIAudio();
  document.getElementById('dayPage').hidden = true;
  document.getElementById('poiPage').hidden = false;
  document.getElementById('poiTitle').textContent = currentPOI.name || 'Tappa';

  const description = currentPOI.description;
  const descriptionText = typeof description === 'string'
    ? description : (description && description.text) || '';
  setOptionalText('poiCategory', currentPOI.category);
  const fallbackDescription = descriptionText || currentPOI.shortDescription || '';
  if (currentPOI.textFile) {
    setOptionalText('poiDescription', 'Caricamento testo…');
    fetch(currentPOI.textFile)
      .then(response => {
        if (!response.ok) throw new Error('Testo POI non trovato');
        return response.text();
      })
      .then(text => {
        if (currentPOI !== poiAtOpen) return;
        setOptionalText('poiDescription', text || fallbackDescription);
      })
      .catch(() => {
        if (currentPOI === poiAtOpen) setOptionalText('poiDescription', fallbackDescription);
      });
  } else {
    setOptionalText('poiDescription', fallbackDescription);
  }
  setOptionalText('poiVisitDuration', currentPOI.visitDuration);
  setOptionalText('poiCuriosities', currentPOI.curiosities, true);
  setOptionalText('poiChildrenCuriosity', currentPOI.childrenCuriosity, true);
  setOptionalText('poiChildrenText', currentPOI.childrenText, true);
  setOptionalText('poiNotes', currentPOI.notes, true);
  if (typeof renderPOITreasureLinks === 'function') renderPOITreasureLinks(currentDay.id, currentPOI.id);

  const audioFile = getPOIAudioFile(currentPOI);
  document.getElementById('playRecordingButton').hidden = !(typeof audioFile === 'string' && audioFile.trim());
  const audioText = currentPOI.audioText || (description && description.audioText) || descriptionText;
  document.getElementById('audioStatus').textContent = 'Audioguida pronta';
  window.scrollTo(0, 0);
}

function getPOIAudioFile(poi) {
  const description = poi && poi.description;
  return poi && (poi.audio || poi.audioFile || (description && typeof description === 'object' && description.audioFile));
}

function setOptionalText(id, value, section = false) {
  const element = document.getElementById(id);
  if (!element) return;
  const text = typeof value === 'string' ? value.trim() : '';
  element.textContent = text;
  if (section) {
    const wrapper = document.getElementById(id + 'Section');
    if (wrapper) wrapper.hidden = !text;
  } else {
    element.hidden = !text;
  }
}

async function downloadDayOffline() {
  const button = document.getElementById('downloadDayButton');
  const status = document.getElementById('offlineStatus');
  if (!currentDay || !currentDay.dataFile) {
    status.textContent = 'Apri una giornata prima di avviare il download.';
    return;
  }
  if (!('serviceWorker' in navigator) || !('MessageChannel' in window)) {
    status.textContent = 'Il download offline non è supportato da questo browser.';
    return;
  }

  const resources = new Set();
  let skippedExternal = 0;
  let invalidPaths = 0;
  const addResource = rawPath => {
    if (typeof rawPath !== 'string' || !rawPath.trim()) return;
    try {
      const url = new URL(rawPath.trim(), document.baseURI);
      if (url.origin !== location.origin) {
        skippedExternal += 1;
        return;
      }
      resources.add(url.href);
    } catch (error) {
      invalidPaths += 1;
    }
  };

  addResource(currentDay.dataFile);
  (currentDayData && Array.isArray(currentDayData.introductions) ? currentDayData.introductions : []).forEach(item => addResource(item && (item.audio || item.audioFile)));
  currentPOIs.forEach(poi => { addResource(getPOIAudioFile(poi)); addResource(poi.textFile); });

  button.disabled = true;
  button.textContent = 'Download in corso…';
  status.textContent = 'Preparazione dei contenuti…';

  try {
    const registration = await navigator.serviceWorker.ready;
    const worker = navigator.serviceWorker.controller || registration.active;
    if (!worker) throw new Error('Service Worker non attivo');

    const results = await new Promise((resolve, reject) => {
      const channel = new MessageChannel();
      const timeout = window.setTimeout(() => reject(new Error('Tempo di download esaurito')), 180000);
      channel.port1.onmessage = event => {
        const data = event.data || {};
        if (data.type === 'progress') {
          status.textContent = 'Download contenuti: ' + data.completed + ' di ' + data.total + '…';
        } else if (data.type === 'complete') {
          window.clearTimeout(timeout);
          resolve(data.results || []);
        } else if (data.type === 'error') {
          window.clearTimeout(timeout);
          reject(new Error(data.message || 'Errore durante il download'));
        }
      };
      worker.postMessage({ type: 'CACHE_URLS', urls: Array.from(resources) }, [channel.port2]);
    });

    const successful = results.filter(item => item.ok).length;
    const failed = results.filter(item => !item.ok);
    let message = successful + ' di ' + resources.size + ' file disponibili offline.';
    if (!currentPOIs.some(poi => {
      const audio = getPOIAudioFile(poi);
      return typeof audio === 'string' && audio.trim();
    })) {
      message += ' Per ora questa giornata non contiene audioguide registrate.';
    }
    if (failed.length) message += ' Non scaricati: ' + failed.length + '.';
    if (skippedExternal) message += ' File su server esterni esclusi: ' + skippedExternal + '.';
    if (invalidPaths) message += ' Percorsi non validi: ' + invalidPaths + '.';
    status.textContent = message;
  } catch (error) {
    console.error('Errore download offline:', error);
    status.textContent = 'Download non completato: ' + error.message;
  } finally {
    button.disabled = false;
    button.textContent = '⬇ Scarica contenuti per uso offline';
  }
}

function openAccommodationPage() {
  stopGPS();
  stopPOIAudio();
  document.getElementById('home').hidden = true;
  document.getElementById('dayPage').hidden = true;
  document.getElementById('poiPage').hidden = true;
  document.getElementById('accommodationPage').hidden = false;
  window.scrollTo(0, 0);
}

function closeAccommodationPage() {
  document.getElementById('accommodationPage').hidden = true;
  document.getElementById('home').hidden = false;
  window.scrollTo(0, 0);
}

function showHome() {
  stopGPS();
  stopPOIAudio();
  currentPOI = null;
  currentDay = null;
  currentDayData = null;
  document.getElementById('dayPage').hidden = true;
  document.getElementById('poiPage').hidden = true;
  document.getElementById('home').hidden = false;
  window.scrollTo(0, 0);
}

function backToDay() {
  stopPOIAudio();
  document.getElementById('poiPage').hidden = true;
  document.getElementById('dayPage').hidden = false;
  if (typeof refreshMapSize === 'function') refreshMapSize();
  window.scrollTo(0, 0);
}

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}
