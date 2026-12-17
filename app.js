'use strict';

const study = window.study;
const number = new Intl.NumberFormat('ru-RU', {maximumFractionDigits: 2});
const byId = id => document.getElementById(id);
const dataset = byId('dataset');
const category = byId('category');
const city = byId('city');
const {jobs, osm} = study.stats;
const cityOptions = [...new Set(study.points.map(point => point[3]).filter(Boolean))];

function option(select, value, label) {
  select.add(new Option(label, value));
}

for (const [index, label] of study.labels.entries()) option(category, String(index), label);
for (const [id, value] of Object.entries({
  'metric-jobs': jobs.unique_vacancies, 'metric-places': jobs.work_places_sum,
  'metric-osm': osm.objects, 'metric-salary': jobs.salary_offer_median_rub,
})) byId(id).textContent = number.format(value) + (id === 'metric-salary' ? ' ₽' : '');

function heroMap() {
  const canvas = byId('hero-map');
  const ctx = canvas.getContext('2d');
  const polygons = study.boundary.type === 'Polygon' ? [study.boundary.coordinates] : study.boundary.coordinates;
  const point = ([lon, lat]) => [45 + (lon - 64.8) * 55, 390 - (lat - 55) * 72];
  const trace = line => line.forEach((value, i) => ctx[i ? 'lineTo' : 'moveTo'](...point(value)));
  const gradient = ctx.createLinearGradient(0, 0, 670, 420);
  gradient.addColorStop(0, '#a63b53');
  gradient.addColorStop(1, '#63142d');
  for (const polygon of polygons) {
    ctx.beginPath();
    for (const ring of polygon) { trace(ring); ctx.closePath(); }
    ctx.fillStyle = gradient;
    ctx.fill('evenodd');
    ctx.strokeStyle = '#e2a295';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }
  ctx.strokeStyle = '#d7a08566';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const line of study.basemap[0]) trace(line);
  ctx.stroke();
  const labels = study.places.filter(place => ['Тюмень', 'Тобольск', 'Ишим'].includes(place[2]));
  for (const [lat, lon, name] of labels) {
    const [x, y] = point([lon, lat]);
    ctx.fillStyle = '#fae6cd';
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '600 16px "Noto Sans", system-ui';
    ctx.fillText(name, x + 10, y - 10);
  }
}

function bars(id, items, select) {
  const container = byId(id);
  const max = Math.max(...items.map(item => item[1]));
  for (const [name, value, key] of items) {
    const row = document.createElement(select ? 'button' : 'div');
    row.className = 'bar-row';
    if (select) {
      row.type = 'button';
      row.addEventListener('click', () => select(key));
    }
    const label = document.createElement('span');
    const count = document.createElement('strong');
    const track = document.createElement('span');
    const fill = document.createElement('span');
    label.textContent = name;
    count.textContent = number.format(value);
    track.className = 'bar-track';
    track.setAttribute('aria-hidden', 'true');
    fill.style.width = `${100 * value / max}%`;
    track.append(fill);
    row.append(label, count, track);
    container.append(row);
  }
}

const detailedStyle = 'https://tiles.openfreemap.org/styles/liberty';
const attribution = '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>';
const emptyFeatures = {type: 'FeatureCollection', features: []};
const feature = (type, coordinates, properties = {}) => ({
  type: 'Feature', geometry: {type, coordinates}, properties,
});
let map, popup;
let onLocalStyle = false;
let jobGroups = new Map();
const studyBounds = [[64.82719, 55.14555], [75.1993, 59.98956]];

function localStyle() {
  const sources = {};
  const layers = [{id: 'background', type: 'background', paint: {'background-color': '#f5efdf'}}];
  for (const [index, coordinates] of study.basemap.entries()) {
    const name = index ? 'local-rivers' : 'local-roads';
    sources[name] = {type: 'geojson', data: feature('MultiLineString', coordinates), attribution};
    layers.push({id: name, source: name, type: 'line',
      paint: {'line-color': index ? '#5991a7' : '#b58562', 'line-width': 1.4}});
  }
  return {version: 8, sources, layers};
}

function addMapLayers() {
  map.addSource('region', {type: 'geojson', data: study.boundary, attribution});
  map.addLayer({id: 'region-outline', source: 'region', type: 'line',
    paint: {'line-color': '#77102f', 'line-width': 2.4}});
  map.addSource('objects', {type: 'geojson', data: emptyFeatures,
    cluster: true, clusterRadius: 45, clusterMaxZoom: 14});
  map.addSource('jobs', {type: 'geojson', data: emptyFeatures, cluster: true,
    clusterRadius: 44, clusterMaxZoom: 15, clusterProperties: {size: ['+', ['get', 'size']]}});
  map.addLayer({id: 'clusters', source: 'objects', type: 'circle', filter: ['has', 'point_count'],
    paint: {'circle-color': '#17696d', 'circle-stroke-color': '#fff9ee', 'circle-stroke-width': 2,
      'circle-radius': ['step', ['get', 'point_count'], 15, 20, 19, 100, 24, 500, 29]}});
  if (!onLocalStyle) {
    map.addLayer({id: 'cluster-counts', source: 'objects', type: 'symbol', filter: ['has', 'point_count'],
      layout: {'text-field': ['to-string', ['get', 'point_count_abbreviated']],
        'text-font': ['Noto Sans Regular'], 'text-size': 12, 'text-allow-overlap': true},
      paint: {'text-color': '#fffaf3'}});
  }
  map.addLayer({id: 'object-points', source: 'objects', type: 'circle', filter: ['!', ['has', 'point_count']],
    paint: {'circle-color': '#17696d', 'circle-radius': 5, 'circle-stroke-color': '#fffaf3', 'circle-stroke-width': 1.5}});
  map.addLayer({id: 'job-points', source: 'jobs', type: 'circle',
    paint: {'circle-color': '#9b2048', 'circle-opacity': .86, 'circle-stroke-color': '#fff9ee',
      'circle-stroke-width': 1.5, 'circle-radius': ['step', ['get', 'size'], 5, 2, 10, 10, 15, 50, 20, 200, 24]}});
  if (!onLocalStyle) {
    map.addLayer({id: 'job-counts', source: 'jobs', type: 'symbol', filter: ['>', ['get', 'size'], 1],
      layout: {'text-field': ['to-string', ['get', 'size']], 'text-font': ['Noto Sans Regular'],
        'text-size': 11, 'text-allow-overlap': true}, paint: {'text-color': '#fffaf3'}});
  }
  renderMap();
}

function initializeMap() {
  try {
    map = new maplibregl.Map({container: 'map', style: detailedStyle, bounds: studyBounds,
      fitBoundsOptions: {padding: 25}, minZoom: 3, maxZoom: 18, scrollZoom: true,
      dragRotate: false, touchPitch: false});
  } catch {
    byId('map-error').hidden = false;
    return;
  }
  const fallback = () => {
    if (onLocalStyle) return;
    onLocalStyle = true;
    const status = byId('map-status');
    status.textContent = 'Подробная подложка недоступна. Показана схема из выгрузки OSM.';
    status.hidden = false;
    map.setStyle(localStyle(), {diff: false});
  };
  const timeout = setTimeout(() => {
    if (!map.getSource('objects')) fallback();
  }, 12000);
  let detailedReady = false;
  map.once('idle', () => { detailedReady = !onLocalStyle; });
  map.on('error', event => {
    const vectorSourceFailed = event.sourceId && map.getSource(event.sourceId)?.type === 'vector';
    const tileRequestFailed = event.error?.url?.startsWith('https://tiles.openfreemap.org/');
    if (!map.getSource('objects') || (!detailedReady && (vectorSourceFailed || tileRequestFailed))) fallback();
  });
  map.on('style.load', () => {
    clearTimeout(timeout);
    addMapLayers();
  });
  map.addControl(new maplibregl.NavigationControl({showCompass: false}), 'top-left');
  map.addControl(new maplibregl.ScaleControl({unit: 'metric'}), 'bottom-left');
  const interactiveLayers = ['clusters', 'object-points', 'job-points'];
  map.on('click', async event => {
    if (!map.getLayer('job-points')) return;
    const [item] = map.queryRenderedFeatures(event.point, {layers: interactiveLayers});
    if (!item) return;
    const {cluster_id: clusterId, point_count: pointCount, key} = item.properties;
    if (item.layer.id === 'clusters') {
      try {
        const zoom = await map.getSource('objects').getClusterExpansionZoom(clusterId);
        map.easeTo({center: item.geometry.coordinates, zoom});
      } catch {
        // Filtering can replace the selected cluster while its zoom is being calculated.
      }
      return;
    }
    if (item.layer.id === 'object-points') {
      popup?.remove();
      popup = new maplibregl.Popup({maxWidth: '240px'}).setLngLat(item.geometry.coordinates)
        .setDOMContent(osmCard(item.properties)).addTo(map);
      return;
    }
    const groups = jobGroups;
    let listings = groups.get(key);
    if (clusterId !== undefined) {
      try {
        const leaves = await map.getSource('jobs').getClusterLeaves(clusterId, pointCount, 0);
        listings = leaves.flatMap(leaf => groups.get(leaf.properties.key) || []);
      } catch {
        return;
      }
    }
    if (groups !== jobGroups || !listings?.length) return;
    popup?.remove();
    popup = new maplibregl.Popup({maxWidth: '340px', className: 'vacancy-popup'})
      .setLngLat(item.geometry.coordinates).setDOMContent(vacancyCard(listings)).addTo(map);
  });
  for (const layer of interactiveLayers) {
    map.on('mouseenter', layer, () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', layer, () => { map.getCanvas().style.cursor = ''; });
  }
}
function updateCityOptions() {
  const current = city.value;
  city.length = 1;
  for (const name of study.cities) {
    if (dataset.value !== 'osm' || cityOptions.includes(name)) option(city, name, name);
  }
  if ([...city.options].some(entry => entry.value === current)) city.value = current;
}

function osmCard({index, type, id}) {
  const card = document.createElement('div');
  const title = document.createElement('strong');
  const link = document.createElement('a');
  title.textContent = study.labels[index];
  link.textContent = 'Открыть в OpenStreetMap';
  link.href = `https://www.openstreetmap.org/${type}/${id}`;
  link.target = '_blank';
  link.rel = 'noopener';
  card.append(title, document.createElement('br'), link);
  return card;
}

function salaryLabel(low, high) {
  if (low && high) return (low === high ? number.format(low) : `${number.format(low)}–${number.format(high)}`) + ' ₽';
  if (low) return `от ${number.format(low)} ₽`;
  if (high) return `до ${number.format(high)} ₽`;
  return '';
}

function vacancyCard(listings = []) {
  const card = document.createElement('section');
  card.className = 'vacancy-card';
  const heading = document.createElement('strong');
  heading.textContent = 'Вакансии в выбранной точке · ' + number.format(listings.length);
  const list = document.createElement('ul');
  const pager = document.createElement('div');
  pager.className = 'vacancy-pager';
  const previous = document.createElement('button');
  const next = document.createElement('button');
  const status = document.createElement('span');
  status.setAttribute('aria-live', 'polite');
  previous.type = next.type = 'button';
  previous.textContent = 'Назад';
  next.textContent = 'Далее';
  pager.append(previous, status, next);
  pager.hidden = listings.length <= 6;
  card.append(heading, list, pager);

  const pageSize = 6;
  let page = 0;
  const draw = () => {
    const start = page * pageSize;
    const end = Math.min(start + pageSize, listings.length);
    list.replaceChildren();
    for (const [title, low, high, url] of listings.slice(start, end)) {
      const entry = document.createElement('li');
      const name = document.createElement(url ? 'a' : 'span');
      name.textContent = title;
      if (url) {
        name.href = url;
        name.target = '_blank';
        name.rel = 'noopener';
      }
      entry.append(name);
      const salary = salaryLabel(low, high);
      if (salary) {
        const label = document.createElement('small');
        label.textContent = salary;
        entry.append(label);
      }
      list.append(entry);
    }
    list.scrollTop = 0;
    previous.disabled = page === 0;
    next.disabled = end >= listings.length;
    status.textContent = `${start + 1}–${end} из ${number.format(listings.length)}`;
  };
  previous.addEventListener('click', () => { page--; draw(); });
  next.addEventListener('click', () => { page++; draw(); });
  draw();
  return card;
}

function renderMap(fit = false) {
  const showJobs = dataset.value !== 'osm';
  const showOsm = dataset.value !== 'jobs';
  const showBoth = showJobs && showOsm;
  byId('category-wrap').hidden = !showOsm;
  byId('map-legend').hidden = !showBoth;
  byId('selection-osm').hidden = !showBoth;
  byId('map-hint').textContent = showOsm && city.value
    ? 'Для города учитываются объекты OSM с подтверждённой городской принадлежностью.'
    : showJobs ? 'Приближай карту и нажимай на круги, чтобы открыть вакансии.' : '';
  jobGroups = new Map();
  if (showJobs) {
    for (const [lat, lon, locality, listings] of study.vacancyPoints) {
      if (city.value && city.value !== locality) continue;
      const key = `${lon},${lat}`;
      if (!jobGroups.has(key)) jobGroups.set(key, []);
      jobGroups.get(key).push(...listings);
    }
  }
  const jobFeatures = [...jobGroups].map(([key, listings]) =>
    feature('Point', key.split(',').map(Number), {key, size: listings.length}));
  const osmFeatures = showOsm ? study.points.filter(row =>
    (!category.value || row[2] === Number(category.value)) && (!city.value || row[3] === city.value))
    .map(([lat, lon, index, , type, id]) => feature('Point', [lon, lat], {index, type, id})) : [];
  const jobCount = jobFeatures.reduce((sum, item) => sum + item.properties.size, 0);
  byId('selection-total').textContent = number.format(showJobs ? jobCount : osmFeatures.length);
  byId('selection-label').textContent = showJobs ? 'вакансий на карте' : 'объектов на карте';
  byId('osm-total').textContent = number.format(osmFeatures.length);
  if (!map?.getSource('objects')) return;

  map.getSource('objects').setData({type: 'FeatureCollection', features: osmFeatures});
  map.getSource('jobs').setData({type: 'FeatureCollection', features: jobFeatures});
  popup?.remove();
  if (fit) {
    const currentFeatures = jobFeatures.concat(osmFeatures);
    const bounds = city.value && currentFeatures.length
      ? currentFeatures.reduce((result, item) => result.extend(item.geometry.coordinates),
        new maplibregl.LngLatBounds()) : studyBounds;
    map.fitBounds(bounds, {padding: 32, maxZoom: 13, duration: 0});
  }
}
dataset.addEventListener('change', () => { updateCityOptions(); renderMap(); });
category.addEventListener('change', () => renderMap());
city.addEventListener('change', () => renderMap(true));
byId('reset').addEventListener('click', () => {
  dataset.value = 'osm';
  category.value = '';
  city.value = '';
  updateCityOptions();
  renderMap(true);
});

function goToMap(layer, key) {
  dataset.value = layer;
  updateCityOptions();
  city.value = layer === 'jobs' ? key : '';
  category.value = layer === 'osm' ? key : '';
  renderMap(true);
  byId('map-section').scrollIntoView();
}

bars('osm-chart', study.labels.map((label, index) =>
  [label, osm.by_category[study.categories[index]], String(index)]).sort((a, b) => b[1] - a[1]),
  key => goToMap('osm', key));
bars('cities-chart', study.jobsByCity.filter(row => study.cities.includes(row.name)).map(row =>
  [row.name, Number(row.count), row.name]), key => goToMap('jobs', key));
bars('professions-chart', jobs.top_20_professions.slice(0, 10).map(row => [row.name, row.count]));
bars('salary-chart', study.salaries.slice(0, 10).map(row => [row.profession, Number(row.median_rub)]));
document.fonts.load('600 16px "Noto Sans"').then(heroMap, heroMap);
initializeMap();
updateCityOptions();
renderMap(true);
