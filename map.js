'use strict';

const $ = id => document.getElementById(id);
const compact = matchMedia('(max-width: 760px), (max-height: 550px)');
const map = L.map('map', {
  zoomControl: false, zoomSnap: 0.1, minZoom: 2, maxZoom: 21, worldCopyJump: true
});
map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
L.control.scale({ imperial: false }).addTo(map);

const plan = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  className: 'plan', maxNativeZoom: 19, maxZoom: 21,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
});
const satellite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
  maxNativeZoom: 19, maxZoom: 21, attribution: 'Images &copy; Esri, Maxar, Earthstar Geographics'
});
// Extrait local du Plan IGN sur l’île, utilisé si des tuiles manquent.
map.createPane('backup').style.zIndex = 190;
const backup = L.imageOverlay('assets/plan-ign.jpg', [
  [48.703627918, 2.475833862], [48.716371275, 2.510166138]
], {
  pane: 'backup', className: 'plan',
  attribution: '<a href="https://www.data.gouv.fr/datasets/plan-ign">Plan IGN © IGN 2026</a>'
});
for (const layer of [plan, satellite]) {
  layer.on('tileerror', e => {
    e.tile.style.visibility = 'hidden';
    if (!map.hasLayer(layer) || map.hasLayer(backup)) return;
    backup.addTo(map);
    if (layer === satellite) {
      setBase(plan);
      notify('Images satellite indisponibles. Retour au plan.');
    }
  });
  layer.on('load', () => {
    const tiles = Array.from(layer.getContainer()?.querySelectorAll('img') ?? []);
    if (tiles.length && tiles.every(t => t.naturalWidth)) map.removeLayer(backup);
  });
}
function setBase(layer) {
  if (map.hasLayer(layer)) return;
  map.removeLayer(backup);
  map.removeLayer(layer === plan ? satellite : plan);
  layer.addTo(map);
  $('plan').setAttribute('aria-pressed', layer === plan);
  $('satellite').setAttribute('aria-pressed', layer === satellite);
}
$('plan').onclick = () => setBase(plan);
$('satellite').onclick = () => setBase(satellite);
setBase(plan);

let toastTimer;
function notify(message) {
  clearTimeout(toastTimer);
  $('toast').textContent = message;
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4000);
}

function setPanel(open) {
  $('panel-body').hidden = !open;
  $('toggle').setAttribute('aria-expanded', open);
  $('toggle').title = open ? 'Masquer les couches' : 'Couches de la carte';
  $('panel').scrollTop = 0;
}
$('toggle').onclick = () => setPanel($('panel-body').hidden);
setPanel(!compact.matches);
compact.onchange = () => setPanel(!compact.matches);
function collapseMobile() {
  if (compact.matches) setPanel(false);
}

function padding() {
  return compact.matches
    ? { paddingTopLeft: [20, 78], paddingBottomRight: [20, editing ? 125 : 94] }
    : { paddingTopLeft: [380, 44], paddingBottomRight: [98, editing ? 120 : 70] };
}
function fit(bounds, maxZoom = 19) {
  if (bounds.isValid()) map.fitBounds(bounds, { ...padding(), maxZoom, animate: false });
}
$('zoom-in').onclick = () => map.zoomIn();
$('zoom-out').onclick = () => map.zoomOut();
map.on('zoomend', () => {
  $('zoom-in').disabled = map.getZoom() >= map.getMaxZoom();
  $('zoom-out').disabled = map.getZoom() <= map.getMinZoom();
  const diameter = Math.min(19, Math.max(10, Math.round(12 + (map.getZoom() - 16.5) * 2)));
  $('map').style.setProperty('--diameter', diameter + 'px');
});
$('fullscreen').hidden = !document.fullscreenEnabled;
$('fullscreen').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    notify('Plein écran indisponible dans ce navigateur.');
  }
};
document.onfullscreenchange = () => {
  const full = !!document.fullscreenElement;
  const title = full ? 'Quitter le plein écran' : 'Plein écran';
  $('fullscreen').title = title;
  $('fullscreen').setAttribute('aria-label', title);
  $('fullscreen').querySelector('use').setAttribute('href', full ? '#shrink' : '#expand');
  map.invalidateSize();
};

// Les positions du relevé restent immuables. Seuls les écarts sont stockés.
// Garder la clé historique pour les corrections existantes.
const storageKey = 'syage:ile-panchout:positions:v1';
function readPositions() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
    const positions = new Map();
    for (const { id } of inventory.points) {
      const pair = saved[id];
      if (Array.isArray(pair) && pair.length === 2 && pair.every(Number.isFinite)
          && Math.abs(pair[0]) <= 85.051129 && Math.abs(pair[1]) <= 180) {
        positions.set(id, pair);
      }
    }
    return positions;
  } catch {
    notify('Impossible de lire les corrections locales.');
    return new Map();
  }
}

let savedPositions = readPositions();
let editing = false;
const moves = [];
const selection = new Set();
let filter = null;
const matches = item => !filter || item.tags.some(tag => filter.has(tag));
const displayName = item => item.common || item.name;
const quantity = (n, name) => n + ' ' + name + (n > 1 ? 's' : '');

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS(svg.namespaceURI, 'use');
  use.setAttribute('href', '#' + name);
  svg.append(use);
  return svg;
}

const studyArea = L.featureGroup();
map.createPane('zoneLabels').style.zIndex = 440;
const zones = inventory.zones.map(zone => {
  const shape = L.polygon(L.GeoJSON.coordsToLatLngs(zone.coordinates, 1), {
    color: '#068061', opacity: .95, weight: 2.3, dashArray: '7 5', fillOpacity: .12
  }).addTo(studyArea);
  const side = ['Zone 1', 'Zone 4'].includes(zone.name) ? 'left' : 'right';
  const edge = shape.getBounds();
  const label = L.tooltip({
    direction: side, pane: 'zoneLabels', className: 'zone-label', opacity: 1
  }).setContent(zone.name);
  shape.on('click', event => {
    const details = element('div', null, 'detail');
    details.append(element('h3', zone.name), element('small', 'Relevé initial'));
    addFields(details, {
      Superficie: zone.area, Points: zone.points, Surfaces: zone.surfaces,
      'Espèces distinctes': zone.species, 'Points envahissants': zone.invasive
    });
    popup(event.latlng, details);
  });
  return { shape, label, side, edge };
});
map.createPane('surfaces').style.zIndex = 420;
const surfaces = inventory.surfaces.map(item => {
  const shape = L.polygon(L.GeoJSON.coordsToLatLngs(item.coordinates, 1), {
    pane: 'surfaces', color: item.invasive ? '#e34b35' : '#df8b0f', weight: 1.7,
    fillColor: item.invasive ? '#fa5943' : '#ffb326', fillOpacity: .35
  });
  shape.bindTooltip(item.name, { sticky: true, className: 'plant-tip' });
  shape.on('click', event => {
    const detail = element('div', null, 'detail');
    detail.append(element('small', 'Surface relevée'), element('h3', item.name));
    if (item.invasive) detail.append(element('strong', 'Envahissante · ' + item.invasive));
    addFields(detail, { Date: formatDate(item), Source: item.source, Remarque: item.remark, Saisie: item.entry });
    popup(event.latlng, detail);
  });
  return { item, shape };
});

const dotIcon = L.divIcon({ className: 'observation', iconSize: [20, 20] });
const trail = L.polyline([], { color: '#143f37', dashArray: '4 5', weight: 2, interactive: false });
const distance = L.tooltip({ direction: 'top', offset: [0, -16], className: 'plant-tip', opacity: 1 });
const meters = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const points = inventory.points.map(item => {
  const marker = L.marker(savedPositions.get(item.id) || item.position, {
    icon: dotIcon,
    alt: displayName(item), riseOnHover: true, riseOffset: 5000,
    zIndexOffset: item.invasive ? 1000 : 0, autoPan: true, autoPanPadding: [50, 50]
  });
  const point = { item, marker };
  marker.bindTooltip(displayName(item), { direction: 'top', offset: [0, -9], className: 'plant-tip' });
  function activate() {
    if (editing) togglePoint(point);
    else showPoint(point);
  }
  marker.on('click', activate);
  marker.on('keypress', e => {
    if (e.originalEvent.key === 'Enter') activate();
  });
  let origins;
  marker.on('dragstart', () => {
    map.closePopup();
    marker.closeTooltip();
    origins = startMove(point);
    trail.setLatLngs([origins.get(marker)]).addTo(map);
  });
  marker.on('drag', () => {
    const current = marker.getLatLng();
    const origin = origins.get(marker);
    translate(origins, map.project(current).subtract(map.project(origin)), marker);
    trail.setLatLngs([origin, current]);
    const label = origins.size > 1 ? quantity(origins.size, 'point') : displayName(item);
    const length = meters.format(origin.distanceTo(current));
    distance.setLatLng(current).setContent(label + ' · ' + length + ' m').addTo(map);
  });
  marker.on('dragend', () => {
    distance.remove();
    trail.remove();
    finishMove(origins);
    origins = null;
  });
  return point;
});

function visible(layer, show) {
  if (show && !map.hasLayer(layer)) layer.addTo(map);
  if (!show && map.hasLayer(layer)) map.removeLayer(layer);
}
function refresh() {
  map.closePopup();
  let total = 0, invasive = 0, areas = 0;
  for (const { shape } of zones) visible(shape, $('zones').checked);
  positionLabels();
  for (const { item, shape } of surfaces) {
    const included = matches(item);
    if (included) areas++;
    visible(shape, included && $('surfaces').checked);
  }
  for (const point of points) {
    const { item, marker } = point;
    const included = matches(item);
    if (included) {
      total++;
      if (item.invasive) invasive++;
    }
    // La couche rouge met en évidence un sous-ensemble de l’inventaire complet.
    const red = item.invasive && $('invasive').checked;
    visible(marker, included && ($('points').checked || red));
    if (!map.hasLayer(marker)) {
      selection.delete(point);
      continue;
    }
    const node = marker.getElement();
    node.classList.toggle('invasive', red);
    node.setAttribute('aria-label', displayName(item));
    if (editing) marker.dragging.enable();
    else {
      marker.dragging.disable();
      node.removeAttribute('aria-pressed');
    }
  }
  $('point-count').textContent = total;
  $('invasive-count').textContent = invasive;
  $('surface-count').textContent = areas;
  $('zone-count').textContent = zones.length;
  updateEditBar();
}
document.querySelectorAll('.layers input').forEach(input => { input.onchange = refresh; });
$('points').parentElement.title = 'Inventaire complet, y compris les espèces envahissantes';
$('invasive').parentElement.title = 'Afficher en rouge les points des espèces envahissantes';
function positionLabels() {
  const size = map.getSize();
  for (const { label, edge, side } of zones) {
    const anchor = [edge.getCenter().lat, side === 'left' ? edge.getWest() : edge.getEast()];
    const pos = map.latLngToContainerPoint(anchor);
    const show = $('zones').checked && map.getZoom() >= 15 && pos.x >= 0 && pos.x <= size.x;
    if (show) {
      // Garder les libellés lisibles même sur les petits écrans.
      const offset = side === 'left' ? -34 : 34;
      pos.x = Math.min(size.x - 31, Math.max(31, pos.x + offset)) - offset;
      label.setLatLng(map.containerPointToLatLng(pos));
    }
    visible(label, show);
  }
}
map.on('moveend', positionLabels);
function recenter() {
  map.closePopup();
  collapseMobile();
  fit(studyArea.getBounds());
}
$('recenter').onclick = recenter;

// Les fiches s’ouvrent aussi au clavier grâce aux marqueurs Leaflet.
function popup(location, content) {
  collapseMobile();
  const { paddingTopLeft, paddingBottomRight } = padding();
  if (compact.matches && $('map').clientWidth < 410) {
    paddingTopLeft[0] = 8;
    paddingBottomRight[0] = 8;
    paddingTopLeft[1] = 105;
  }
  L.popup({
    maxHeight: Math.max(120, $('map').clientHeight - paddingTopLeft[1] - paddingBottomRight[1] - 42),
    autoPanPaddingTopLeft: paddingTopLeft, autoPanPaddingBottomRight: paddingBottomRight,
    offset: [0, -8]
  }).setLatLng(location).setContent(content).openOn(map);
}
function addFields(detail, fields) {
  const dl = element('dl');
  for (const [label, value] of Object.entries(fields)) {
    if (value) dl.append(element('dt', label), element('dd', String(value)));
  }
  detail.append(dl);
}
function formatDate(item) {
  return item.date.split('-').reverse().join('/');
}
function showPoint(point) {
  const { item, marker } = point;
  marker.closeTooltip();
  const at = marker.getLatLng();
  const detail = element('div', null, 'detail');
  const nearby = points.filter(p => map.hasLayer(p.marker) && p.marker.getLatLng().equals(at));
  if (nearby.length > 1) {
    const select = element('select');
    select.setAttribute('aria-label', 'Observations au même endroit');
    nearby.forEach(({ item }, i) => select.add(new Option((i + 1) + ' · ' + displayName(item), i)));
    select.selectedIndex = nearby.indexOf(point);
    select.onchange = () => showPoint(nearby[select.selectedIndex]);
    detail.append(select);
  }
  if (item.image) {
    const image = element('img');
    image.alt = displayName(item);
    image.src = item.image;
    image.onerror = () => image.remove();
    detail.append(image);
  }
  if (item.invasive) detail.append(element('strong', 'Espèce exotique envahissante'));
  detail.append(element('h3', displayName(item)));
  if (item.common) detail.append(element('em', item.name));
  addFields(detail, {
    Famille: item.family, Date: formatDate(item), Source: item.source, Notes: item.notes,
    Position: at.lat.toFixed(6) + ', ' + at.lng.toFixed(6)
  });
  if (item.url) {
    const link = element('a', 'Voir la fiche Pl@ntNet');
    link.href = item.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    detail.append(link);
  }
  const move = element('button', 'Déplacer ce point', 'primary');
  move.prepend(icon('move'));
  move.onclick = () => {
    if (!editing) startEdit();
    map.closePopup();
    fit(L.latLngBounds([at]), Math.max(20, map.getZoom()));
    selection.add(point);
    updateEditBar();
    marker.getElement().focus({ preventScroll: true });
  };
  detail.append(move);
  if (!at.equals(item.position)) {
    const reset = element('button', 'Rétablir la position initiale');
    reset.onclick = () => {
      if (!editing) startEdit();
      map.closePopup();
      marker.setLatLng(item.position);
      finishMove(new Map([[marker, at]]));
      fit(L.latLngBounds([item.position]), map.getZoom());
    };
    detail.append(reset);
  }
  popup(at, detail);
}

// Sélection additive par clic, toucher ou rectangle.
function togglePoint(point) {
  map.closePopup();
  point.marker.closeTooltip();
  if (!selection.delete(point)) selection.add(point);
  updateEditBar();
}

const area = $('selection-area');
const box = $('selection-box');
let boxStart;
function setBoxMode(active) {
  map.closePopup();
  if (active) collapseMobile();
  area.hidden = !active;
  box.hidden = true;
  boxStart = null;
  $('box-mode').setAttribute('aria-pressed', active);
  updateEditBar();
}
$('box-mode').onclick = () => setBoxMode(area.hidden);
$('deselect').onclick = () => {
  selection.clear();
  setBoxMode(false);
};

area.onpointerdown = e => {
  if (!e.isPrimary || e.button !== 0) return;
  area.setPointerCapture(e.pointerId);
  boxStart = map.mouseEventToContainerPoint(e);
};
area.onpointermove = e => {
  if (!boxStart || !area.hasPointerCapture(e.pointerId)) return;
  const bounds = L.bounds(boxStart, map.mouseEventToContainerPoint(e));
  const size = bounds.getSize();
  box.hidden = false;
  Object.assign(box.style, {
    left: bounds.min.x + 'px', top: bounds.min.y + 'px',
    width: size.x + 'px', height: size.y + 'px'
  });
};
area.onpointerup = e => {
  if (!boxStart || !area.hasPointerCapture(e.pointerId)) return;
  const bounds = L.bounds(boxStart, map.mouseEventToContainerPoint(e));
  let hits = 0;
  for (const point of points) {
    const marker = point.marker;
    if (map.hasLayer(marker) && bounds.contains(map.latLngToContainerPoint(marker.getLatLng()))) {
      selection.add(point);
      hits++;
    }
  }
  setBoxMode(false);
  if (!hits) notify('Aucun point dans le rectangle.');
};
area.onpointercancel = () => setBoxMode(false);

// Une session d’édition peut contenir plusieurs déplacements, même après filtrage.
function startEdit() {
  $('toast').hidden = true;
  editing = true;
  // Deux sélections tactiles rapides sont interprétées comme un double-clic par Leaflet.
  map.doubleClickZoom.disable();
  collapseMobile();
  if (!points.some(p => map.hasLayer(p.marker))) {
    $('points').checked = true;
    if (!points.some(p => matches(p.item))) resetFilter();
  }
  if (compact.matches && !filter && map.getBounds().contains(studyArea.getBounds())) recenter();
  document.body.classList.add('editing');
  $('browse-actions').hidden = true;
  $('editing').hidden = $('edit-actions').hidden = false;
  refresh();
}
function changed(point) {
  const { item, marker } = point;
  return !marker.getLatLng().equals(savedPositions.get(item.id) || item.position);
}
function updateEditBar() {
  if (!editing) return;
  let count = 0;
  for (const point of points) {
    const dirty = changed(point);
    if (dirty) count++;
    const node = point.marker.getElement();
    if (!node) continue;
    const selected = selection.has(point);
    node.classList.toggle('changed', dirty);
    node.classList.toggle('selected', selected);
    node.setAttribute('aria-pressed', selected);
    const offset = (selected ? 10000 : 0) + (point.item.invasive ? 1000 : 0);
    if (point.marker.options.zIndexOffset !== offset) point.marker.setZIndexOffset(offset);
  }
  $('save').disabled = count === 0;
  $('undo-move').disabled = moves.length === 0;
  $('deselect').hidden = !selection.size;
  const n = selection.size;
  const selectedLabel = quantity(n, 'point') + (n > 1 ? ' sélectionnés' : ' sélectionné');
  const movedLabel = quantity(count, 'point') + (count > 1 ? ' déplacés' : ' déplacé');
  if (!area.hidden) {
    $('guide').textContent = 'Tracez un rectangle sur la carte';
    $('hint').textContent = n ? selectedLabel : 'Entourez les points à sélectionner';
  } else if (n) {
    $('guide').textContent = selectedLabel;
    $('hint').textContent = count ? movedLabel + ' · Sauvegarde locale' : 'Faites glisser un point sélectionné';
  } else {
    $('guide').textContent = count ? movedLabel : 'Sélectionnez un ou plusieurs points';
    $('hint').textContent = 'Enregistrement dans ce navigateur uniquement';
  }
}

// Un geste correspond à une seule entrée dans l’historique, même pour un groupe.
function startMove(point) {
  if (selection.size && !selection.has(point)) {
    selection.clear();
    updateEditBar();
  }
  const origins = new Map();
  for (const { marker } of selection.size ? selection : [point]) {
    origins.set(marker, marker.getLatLng());
  }
  return origins;
}

function translate(origins, delta, draggedMarker) {
  // Leaflet déplace déjà le point saisi. Appliquer le même vecteur aux autres
  // depuis leurs positions de départ, sans arrondir les coordonnées à des pixels.
  for (const [marker, origin] of origins) {
    if (marker !== draggedMarker) marker.setLatLng(map.unproject(map.project(origin).add(delta)));
  }
}

function restore(origins) {
  for (const [marker, origin] of origins) marker.setLatLng(origin);
}

function finishMove(origins) {
  for (const [marker, origin] of origins) {
    const end = marker.getLatLng();
    if (Math.abs(end.lat) > 85.051129) {
      restore(origins);
      notify('Déplacement hors de la carte.');
      return;
    }
    if (Math.abs(end.lng) > 180) marker.setLatLng(end.wrap());
    if (marker.getLatLng().equals(origin)) {
      marker.setLatLng(origin);
      origins.delete(marker);
    }
  }
  if (origins.size) moves.push(origins);
  updateEditBar();
}

function undo() {
  if (!moves.length) return;
  map.closePopup();
  restore(moves.pop());
  updateEditBar();
}
function endEdit() {
  $('toast').hidden = true;
  editing = false;
  map.doubleClickZoom.enable();
  selection.clear();
  setBoxMode(false);
  moves.length = 0;
  document.body.classList.remove('editing');
  $('browse-actions').hidden = false;
  $('backup-export').hidden = true;
  $('editing').hidden = $('edit-actions').hidden = true;
  for (const { marker, item } of points) {
    marker.setLatLng(savedPositions.get(item.id) || item.position);
    marker.setZIndexOffset(item.invasive ? 1000 : 0);
    marker.getElement()?.classList.remove('selected', 'changed');
    marker.options.draggable = false;
  }
  refresh();
}
function save() {
  const positions = new Map();
  for (const { item, marker } of points) {
    const location = marker.getLatLng();
    if (!location.equals(item.position)) positions.set(item.id, [location.lat, location.lng]);
  }
  try {
    localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(positions)));
  } catch {
    notify('Stockage indisponible. Exportez vos points pour les conserver.');
    $('backup-export').hidden = false;
    return;
  }
  savedPositions = positions;
  endEdit();
  notify('Positions enregistrées dans ce navigateur.');
}
$('edit').onclick = startEdit;
$('cancel').onclick = endEdit;
$('save').onclick = save;
$('undo-move').onclick = undo;
document.addEventListener('keydown', e => {
  if (!editing || e.target.closest('input, select')) return;
  if (e.key === 'Escape') {
    if (!area.hidden) setBoxMode(false);
    else $('deselect').click();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    undo();
  }
  const point = points.find(p => p.marker.getElement() === e.target);
  if (point && e.key === ' ') {
    e.preventDefault();
    togglePoint(point);
    return;
  }
  const delta = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
  if (!point || !delta) return;
  e.stopPropagation();
  e.preventDefault();
  map.closePopup();
  const origins = startMove(point);
  translate(origins, L.point(delta).multiplyBy(e.shiftKey ? 10 : 1));
  finishMove(origins);
}, true);
window.addEventListener('beforeunload', e => {
  if (editing && points.some(changed)) {
    e.preventDefault();
    e.returnValue = '';
  }
});
$('backup-export').onclick = $('export').onclick = () => {
  const features = points.map(({ item, marker }) => {
    const { id, position, tags, ...properties } = item;
    const { lat, lng } = marker.getLatLng();
    return {
      type: 'Feature', id, properties,
      geometry: { type: 'Point', coordinates: [lng, lat] }
    };
  });
  const file = new Blob([JSON.stringify({ type: 'FeatureCollection', features }, null, 2)], {
    type: 'application/geo+json'
  });
  const link = element('a');
  link.href = URL.createObjectURL(file);
  link.download = 'dynarisk-points.geojson';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};

// Recherche par nom courant, nom scientifique ou genre.
const query = $('query');
const results = $('results');
const normalize = text => text.toLowerCase().normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').replace(/[-’']/g, ' ').replace(/\s+/g, ' ').trim();

let activeQuery = '';
function filterBy(taxa, label) {
  activeQuery = label;
  filter = taxa.length ? new Set(taxa.map(t => t.id)) : null;
  results.hidden = true;
  query.value = label;
  $('clear').hidden = !filter;
  const bounds = L.latLngBounds([]);
  let np = 0, ns = 0;
  if (filter) {
    points.filter(p => matches(p.item)).forEach(p => {
      bounds.extend(p.marker.getLatLng());
      np++;
    });
    surfaces.filter(s => matches(s.item)).forEach(s => {
      bounds.extend(s.shape.getBounds());
      ns++;
    });
    if (np) $('points').checked = true;
    if (ns) $('surfaces').checked = true;
  }
  for (const button of $('species-list').children) {
    button.setAttribute('aria-pressed', !!filter?.has(button.dataset.id));
  }
  collapseMobile();
  refresh();
  if (filter) {
    fit(bounds.pad(.15));
    notify(quantity(np, 'point') + ' · ' + quantity(ns, 'surface'));
  } else recenter();
}
function resetFilter() { filterBy([], ''); }
$('clear').onclick = resetFilter;
function suggestions() {
  const term = normalize(query.value);
  return inventory.taxa.filter(t => normalize(t.label).includes(term));
}
function suggest() {
  $('clear').hidden = !query.value && !filter;
  const taxa = suggestions();
  results.replaceChildren();
  if (!taxa.length) results.append(element('p', 'Aucune espèce correspondante.'));
  for (const taxon of taxa) {
    const option = element('button', taxon.label);
    option.onclick = () => filterBy([taxon], taxon.label);
    results.append(option);
  }
  results.hidden = false;
}
query.oninput = () => {
  if (!query.value) resetFilter();
  else suggest();
};
query.onfocus = suggest;
query.onclick = () => { if (results.hidden) suggest(); };
query.onkeydown = e => {
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    results.querySelector('button')?.focus();
  }
  if (e.key !== 'Enter') return;
  if (!normalize(query.value)) return resetFilter();
  const taxa = suggestions();
  const exact = taxa.find(t => normalize(t.label) === normalize(query.value));
  if (exact) filterBy([exact], exact.label);
  else if (taxa.length) filterBy(taxa, taxa.length === 1 ? taxa[0].label : query.value);
  else suggest();
};
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeSuggestions();
});
function closeSuggestions() {
  results.hidden = true;
  query.value = activeQuery;
  $('clear').hidden = !filter;
}
document.addEventListener('pointerdown', e => {
  if (!e.target.closest('.search')) closeSuggestions();
  if (e.target.closest('#map')) collapseMobile();
});

const invasiveSpecies = inventory.taxa.filter(taxon => taxon.invasive).map(taxon => {
  const records = inventory.points.filter(p => p.tags.includes(taxon.id));
  const areas = inventory.surfaces.filter(s => s.tags.includes(taxon.id));
  return { taxon, count: records.length, areas: areas.length, image: records.find(p => p.image)?.image };
}).sort((a, b) => b.count - a.count);
function renderSpecies(expanded) {
  $('species-list').replaceChildren();
  for (const { taxon, count, areas, image } of invasiveSpecies.slice(0, expanded ? undefined : 3)) {
    const button = element('button');
    button.dataset.id = taxon.id;
    button.title = quantity(count, 'point') + ' · ' + quantity(areas, 'surface');
    button.setAttribute('aria-pressed', !!filter?.has(taxon.id));
    const avatar = element('span', null, 'avatar');
    if (image) {
      const photo = element('img');
      photo.alt = '';
      photo.onerror = () => avatar.replaceChildren(icon('leaf'));
      photo.src = image;
      avatar.append(photo);
    } else avatar.append(icon('leaf'));
    const [common, scientific] = taxon.label.split(' (');
    const name = element('span', common);
    name.append(element('small', scientific.slice(0, -1)));
    button.append(avatar, name, element('b', count ? String(count) : areas + ' surf.'));
    button.onclick = () => {
      if (filter?.size === 1 && filter.has(taxon.id)) resetFilter();
      else filterBy([taxon], taxon.label);
    };
    $('species-list').append(button);
  }
  $('show-all').setAttribute('aria-expanded', expanded);
  $('show-all').querySelector('span').textContent = expanded ? 'Voir moins' : 'Voir les ' + invasiveSpecies.length + ' espèces';
}
$('show-all').onclick = () => {
  const expanded = $('show-all').getAttribute('aria-expanded') !== 'true';
  renderSpecies(expanded);
  const panel = $('panel');
  panel.scrollTop = expanded ? $('species-list').getBoundingClientRect().top
    - panel.getBoundingClientRect().top + panel.scrollTop - $('toggle').offsetHeight - 38 : 0;
};
renderSpecies(false);
recenter();
refresh();
