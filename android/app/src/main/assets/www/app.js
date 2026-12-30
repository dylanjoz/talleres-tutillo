const STORE_KEY = 'talleres-tutillo-prototipo-v2';
const SYNC_API_URL = 'https://script.google.com/macros/s/AKfycbx1JPvBECRArGZgiFzWm_tRgIssALZZnHlbWyoWDqMMfD2iE-LixCF6IHDxbnqWvWGClQ/exec';
const SYNC_KEYS = ['settings', 'services', 'parts', 'history', 'jobs', 'quote'];

const serviceSeed = [];

const placeholderSvg = (label, color) => `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="720" height="480" viewBox="0 0 720 480"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#182839"/><stop offset="1" stop-color="${color}"/></linearGradient></defs><rect width="720" height="480" fill="url(#g)"/><circle cx="580" cy="86" r="150" fill="rgba(255,255,255,.08)"/><circle cx="110" cy="390" r="180" fill="rgba(255,255,255,.04)"/><text x="360" y="228" fill="white" font-family="Arial" font-size="36" font-weight="700" text-anchor="middle">${label}</text><text x="360" y="272" fill="#d7e4f1" font-family="Arial" font-size="17" text-anchor="middle">Foto de muestra</text></svg>`)}`;

const initialState = {
  view: 'dashboard',
  settings: { workshop:'Talleres Tutillo', phone:'', city:'', address:'', taxId:'', currency:'USD', laborRate:'', margin:'', bank:'Banco Pichincha', accountHolder:'Pedro Tutillo', account:'', accountType:'Cuenta corriente', sync:true },
  services: serviceSeed,
  parts: [],
  history: [],
  jobs: [],
  quote: { client:'', whatsapp:'', address:'', vehicleType:'Carro', model:'', plate:'', mileage:'', hybrid:false, diagnosis:'', work:'', deliveryDate:'', warranty:'', serviceIds:[], parts:[], notes:'', payment:'Pendiente' },
  servicesFilter: 'Todos',
  partsSearch: '',
  partsFilter: 'Todos',
  quoteServiceFilter: 'Todos',
  jobsSearch: '',
  jobsFilter: 'Todos',
  jobsDate: ''
};

let state = loadState();
let syncReady = false;
let syncInProgress = false;
let syncTimer = null;
const $ = (selector) => document.querySelector(selector);
const money = (value) => new Intl.NumberFormat('en-US', { style:'currency', currency:'USD' }).format(Number(value || 0));
const escapeHtml = (value='') => String(value).replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#039;','"':'&quot;'}[c]));
function imageUrl(value='') {
  const source=String(value || '');
  const match=source.match(/^https:\/\/drive\.google\.com\/uc\?export=view&id=([^&]+)/);
  return match ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(match[1])}&sz=w1200` : source;
}

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY));
    if (!saved) return structuredClone(initialState);
    return { ...structuredClone(initialState), ...saved, settings:{...initialState.settings, ...(saved.settings || {})}, quote:{...initialState.quote, ...(saved.quote || {})}, services:saved.services || structuredClone(serviceSeed), parts:saved.parts || structuredClone(initialState.parts), history:saved.history || [], jobs:saved.jobs || structuredClone(initialState.jobs) };
  } catch { return structuredClone(initialState); }
}
function syncPayload() {
  return SYNC_KEYS.reduce((payload, key) => {
    payload[key] = state[key];
    return payload;
  }, {});
}

function applyRemoteState(remote) {
  if (!remote || typeof remote !== 'object') return;
  state = {
    ...state,
    ...remote,
    settings: { ...state.settings, ...(remote.settings || {}) },
    quote: { ...state.quote, ...(remote.quote || {}) },
    services: Array.isArray(remote.services) ? remote.services : state.services,
    parts: Array.isArray(remote.parts) ? remote.parts : state.parts,
    history: Array.isArray(remote.history) ? remote.history : state.history,
    jobs: Array.isArray(remote.jobs) ? remote.jobs : state.jobs
  };
}

function hasRemoteData(remote) {
  return !!remote && ['services', 'parts', 'history', 'jobs'].some(key => Array.isArray(remote[key]) && remote[key].length);
}

async function syncFromCloud() {
  try {
    const response = await fetch(`${SYNC_API_URL}?t=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Respuesta ${response.status}`);
    const result = await response.json();
    if (hasRemoteData(result.state)) {
      applyRemoteState(result.state);
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
      render();
    }
    syncReady = true;
    if (!hasRemoteData(result.state) && (state.parts.length || state.jobs.length || state.history.length || state.services.length)) await syncToCloud();
    showToast('Sincronización conectada');
  } catch (error) {
    console.warn('No se pudo conectar con Google:', error);
    syncReady = true;
    showToast('Sin conexión a la nube; se guardará en este dispositivo.');
  }
}

async function syncToCloud() {
  if (!syncReady || syncInProgress) return;
  syncInProgress = true;
  try {
    const response = await fetch(SYNC_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'save', state: syncPayload() })
    });
    if (!response.ok) throw new Error(`Respuesta ${response.status}`);
    const result = await response.json();
    if (!result.ok) throw new Error(result.error || 'No se pudo guardar');
    if (result.state) {
      applyRemoteState(result.state);
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
    }
  } catch (error) {
    console.warn('No se pudo sincronizar:', error);
  } finally {
    syncInProgress = false;
  }
}

function saveState() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
    if (syncReady) {
      clearTimeout(syncTimer);
      syncTimer = setTimeout(syncToCloud, 700);
    }
    return true;
  } catch (error) {
    console.error('No se pudo guardar el estado local:', error);
    showToast('No se pudo guardar. La foto puede ser demasiado grande.');
    return false;
  }
}

function parseUserNumber(value, fallback=0) {
  const text=String(value ?? '').trim().replace(/\s/g,'').replace(',', '.');
  if (!text) return fallback;
  const number=Number(text);
  return Number.isFinite(number) ? number : fallback;
}

function readCompressedImage(file, maxSide=1200) {
  return new Promise((resolve, reject)=>{
    const reader=new FileReader();
    reader.onerror=()=>reject(new Error('No se pudo leer la fotografía.'));
    reader.onload=()=>{
      const image=new Image();
      image.onerror=()=>reject(new Error('La fotografía no es válida.'));
      image.onload=()=>{
        const scale=Math.min(1, maxSide/Math.max(image.width,image.height));
        const canvas=document.createElement('canvas');
        canvas.width=Math.max(1,Math.round(image.width*scale));
        canvas.height=Math.max(1,Math.round(image.height*scale));
        canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
        resolve(canvas.toDataURL('image/jpeg',0.78));
      };
      image.src=reader.result;
    };
    reader.readAsDataURL(file);
  });
}
function showToast(message) { const toast=$('#toast'); toast.textContent=message; toast.classList.add('show'); clearTimeout(showToast.timer); showToast.timer=setTimeout(()=>toast.classList.remove('show'),2600); }
function injectSimpleStyles() {
  if(document.querySelector('#simple-flow-styles')) return;
  const style=document.createElement('style'); style.id='simple-flow-styles'; style.textContent=`
    .button-large{padding:13px 18px;font-size:15px}
    .simple-actions{display:grid;gap:12px;max-width:760px;margin-bottom:18px}
    .simple-action{display:flex;align-items:center;gap:14px;width:100%;text-align:left;color:var(--text);background:linear-gradient(145deg,rgba(27,37,49,.98),rgba(18,26,36,.98));border:1px solid var(--border);border-radius:16px;padding:18px;min-height:82px;box-shadow:var(--shadow)}
    .simple-action:hover,.simple-action-main{border-color:var(--orange)}
    .simple-action-main{background:linear-gradient(100deg,rgba(255,107,33,.17),rgba(27,37,49,.98))}
    .simple-action-icon{width:42px;height:42px;display:grid;place-items:center;border-radius:12px;background:rgba(255,107,33,.14);font-size:23px;flex:0 0 auto}
    .simple-action strong,.simple-action small{display:block}.simple-action strong{font-size:16px}.simple-action small{color:var(--muted);margin-top:4px;font-size:12px}.simple-action b{margin-left:auto;color:var(--orange-soft);font-size:27px;font-weight:400}
    .simple-help{max-width:760px;margin-bottom:18px}.simple-steps{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:15px}.simple-steps span{color:var(--muted-2);font-size:12px;line-height:1.4}.simple-steps b{display:inline-grid;place-items:center;width:24px;height:24px;margin-right:5px;border-radius:50%;background:var(--orange);color:#1a0d06}
    .whatsapp-editor{margin-top:16px}.whatsapp-editor label{display:block;color:var(--muted-2);text-transform:uppercase;font-size:10px;letter-spacing:1px;font-weight:800;margin-bottom:7px}.whatsapp-editor textarea{min-height:245px;background:#0b1017;line-height:1.45}
    @media(max-width:520px){.simple-steps{grid-template-columns:1fr 1fr}.simple-action{padding:15px}.simple-action strong{font-size:15px}}
  `; document.head.appendChild(style);
}
function statusLabel(status) { return ({paid:'Pagada', pending:'Pendiente', draft:'Borrador'})[status] || status; }
function setView(view) { state.view=view; saveState(); render(); window.scrollTo({top:0, behavior:'smooth'}); }
function selectedServices() { return state.quote.serviceIds.map(id=>state.services.find(s=>s.id===id)).filter(Boolean); }
function selectedParts() { return state.quote.parts.map(item=>({ ...item, part:state.parts.find(p=>p.id===item.id) })).filter(item=>item.part); }
function quoteTotals() { const labor=selectedServices().reduce((sum,s)=>sum+(Number(s.hours)*Number(state.settings.laborRate)),0); const parts=selectedParts().reduce((sum,item)=>sum+(Number(item.price)*Number(item.quantity)),0); return { labor, parts, total:labor+parts }; }

function render() {
  document.querySelectorAll('[data-view]').forEach(el=>el.classList.toggle('active', el.dataset.view===state.view));
  const content=$('#app-content');
  const views={dashboard:renderDashboard, quote:renderQuoteV2, services:renderServicesV2, parts:renderPartsV2, jobs:renderJobsV2, history:renderHistory, settings:renderSettings};
  content.innerHTML=(views[state.view] || renderDashboard)();
  bindContentEvents();
  document.querySelectorAll('[data-view]').forEach(el=>el.onclick=()=>setView(el.dataset.view));
  $('#low-stock-count').textContent=state.parts.filter(p=>p.stock<=p.min).length;
}

function pageHeading(eyebrow, title, description, actions='') { return `<div class="view-heading"><div class="heading-copy"><div class="eyebrow">${eyebrow}</div><h1>${title}</h1><p>${description}</p></div><div class="button-row">${actions}</div></div>`; }

function renderDashboard() {
  const activeJobs=state.jobs.filter(x=>x.status!=='ready'&&x.status!=='delivered').length;
  return pageHeading('Talleres Tutillo','Hola, Pedro','¿Qué deseas hacer hoy?','<button class="button primary button-large" data-view-action="quote">+ Nueva cotización</button>')+
  `<section class="simple-actions"><button class="simple-action simple-action-main" data-view-action="quote"><span class="simple-action-icon">🧾</span><span><strong>Nueva cotización</strong><small>Cliente, carro, diagnóstico y precio</small></span><b>›</b></button><button class="simple-action" data-view-action="jobs"><span class="simple-action-icon">🚗</span><span><strong>Ver trabajos</strong><small>${activeJobs?`${activeJobs} carro(s) en seguimiento`:'Revisar la bitácora de cada carro'}</small></span><b>›</b></button><button class="simple-action" data-view-action="parts"><span class="simple-action-icon">🔩</span><span><strong>Buscar repuesto</strong><small>Consultar fotos, marca y stock</small></span><b>›</b></button></section>
  <section class="card simple-help"><div class="eyebrow">Cómo usarla</div><h2>Solo sigue estos 4 pasos</h2><div class="simple-steps"><span><b>1</b> Registra al cliente</span><span><b>2</b> Anota el diagnóstico</span><span><b>3</b> Coloca el precio</span><span><b>4</b> Envía por WhatsApp</span></div></section>
  ${state.jobs.length?`<section class="card"><div class="section-head"><div><h2>Último trabajo</h2><p>Ábrelo para actualizar su estado.</p></div><button class="button ghost" data-view-action="jobs">Ver todos</button></div><div class="mini-row"><div class="mini-row-main"><div class="mini-title">${escapeHtml(state.jobs[0].client)} · ${escapeHtml(state.jobs[0].vehicle)}</div><div class="mini-meta">${escapeHtml(state.jobs[0].updated)}</div></div><span class="status ${state.jobs[0].status}">${jobStatusLabel(state.jobs[0].status)}</span></div></section>`:''}`;
}

function renderQuote() {
  const totals=quoteTotals(); const selected=selectedServices(); const selectedP=selectedParts();
  const visibleServices=state.services.filter(s=>state.quoteServiceFilter==='Todos'||s.category===state.quoteServiceFilter).slice(0,8);
  const cats=['Todos', ...new Set(state.services.map(s=>s.category))];
  return pageHeading('Cotización nueva','Cotizar un trabajo','Agrega servicios y repuestos; el total se actualiza automáticamente.','<button class="button ghost" data-action="reset-quote">Limpiar</button>')+
  `<div class="quote-layout"><div><section class="card"><div class="step-title"><span class="step-number">1</span><div><h2>Cliente y vehículo</h2><div class="help-text">Estos datos aparecen en el PDF y en el enlace del cliente.</div></div></div><div class="form-grid"><div class="field"><label>Nombre del cliente</label><input data-quote-field="client" value="${escapeHtml(state.quote.client)}" placeholder="Ej: Don Ramiro"></div><div class="field"><label>WhatsApp</label><input data-quote-field="whatsapp" value="${escapeHtml(state.quote.whatsapp)}" placeholder="09 9999 9999"></div><div class="field full"><label>Dirección (opcional)</label><input data-quote-field="address" value="${escapeHtml(state.quote.address)}" placeholder="Calle y ciudad"></div></div><div class="step-title" style="margin-top:22px"><span class="step-number">2</span><div><h2>Vehículo</h2><div class="help-text">Los servicios se pueden filtrar por tipo.</div></div></div><div class="vehicle-toggle">${['Automóvil','Motocicleta','Diésel','Línea pesada'].map(v=>`<button class="choice-button ${state.quote.vehicleType===v?'active':''}" data-vehicle="${v}">${v}</button>`).join('')}</div><div class="form-grid" style="margin-top:14px"><div class="field"><label>Modelo</label><input data-quote-field="model" value="${escapeHtml(state.quote.model)}" placeholder="Ej: Chevrolet D-Max 2018"></div><div class="field"><label>Placa / patente</label><input data-quote-field="plate" value="${escapeHtml(state.quote.plate)}" placeholder="ABC-1234"></div><div class="field"><label> kilometraje</label><input data-quote-field="mileage" value="${escapeHtml(state.quote.mileage)}" placeholder="Ej: 85.000 km"></div><label class="toggle-row" style="border:0; padding:8px 0; align-self:end"><span><strong>Híbrido / eléctrico</strong><small class="help-text" style="display:block">Suma 30% a la mano de obra</small></span><span class="switch"><input type="checkbox" data-quote-field="hybrid" ${state.quote.hybrid?'checked':''}><span class="slider"></span></span></label></div></section>
  <section class="card" style="margin-top:18px"><div class="step-title"><span class="step-number">3</span><div><h2>Mano de obra</h2><div class="help-text">Toca un servicio para agregarlo. Hora técnica: ${money(state.settings.laborRate)}.</div></div></div><div class="category-tabs">${cats.map(c=>`<button class="filter-button ${state.quoteServiceFilter===c?'active':''}" data-quote-category="${c}">${c}</button>`).join('')}</div><div class="catalog-grid">${visibleServices.map(s=>`<button class="catalog-item ${state.quote.serviceIds.includes(s.id)?'selected':''}" data-service-id="${s.id}"><div class="catalog-icon">${s.icon}</div><div class="catalog-name">${escapeHtml(s.name)}</div><div class="catalog-meta">${s.hours} h · ${money(s.hours*state.settings.laborRate)}</div></button>`).join('')}</div></section>
  <section class="card" style="margin-top:18px"><div class="step-title"><span class="step-number">4</span><div><h2>Repuestos</h2><div class="help-text">Selecciona los repuestos; el precio de venta ya incluye tu margen.</div></div></div><div class="catalog-grid">${state.parts.slice(0,6).map(p=>`<button class="catalog-item ${selectedP.some(i=>i.id===p.id)?'selected':''}" data-part-id="${p.id}" ${p.stock===0?'disabled':''}><div class="catalog-icon">${p.stock===0?'⛔':'🔩'}</div><div class="catalog-name">${escapeHtml(p.name)}</div><div class="catalog-meta">${money(p.price)} · stock ${p.stock}</div></button>`).join('')}</div><button class="button ghost" style="margin-top:12px" data-view-action="parts">Administrar catálogo de repuestos →</button></section>
  <section class="card" style="margin-top:18px"><div class="field"><label>Notas para el cliente</label><textarea data-quote-field="notes" placeholder="Ej: El precio puede variar si se encuentran daños adicionales.">${escapeHtml(state.quote.notes)}</textarea></div></section></div>
  <aside class="quote-side"><section class="card"><div class="section-head"><div><h2>Resumen</h2><p>${selected.length+selectedP.length} conceptos agregados</p></div><span class="status draft">Borrador</span></div><div class="quote-items">${selected.map(s=>`<div class="quote-item"><div class="quote-item-info"><div class="quote-item-name">${escapeHtml(s.name)}</div><div class="quote-item-meta">${s.hours} h de mano de obra</div></div><div class="quote-item-right"><strong>${money(s.hours*state.settings.laborRate)}</strong><button class="remove-item" data-remove-service="${s.id}">×</button></div></div>`).join('')}${selectedP.map(item=>`<div class="quote-item"><div class="quote-item-info"><div class="quote-item-name">${escapeHtml(item.part.name)}</div><div class="quote-item-meta">${item.quantity} × ${money(item.price)}</div></div><div class="quote-item-right"><strong>${money(item.price*item.quantity)}</strong><button class="remove-item" data-remove-part="${item.id}">×</button></div></div>`).join('')}${!selected.length&&!selectedP.length?'<div class="empty">Todavía no agregas servicios ni repuestos.</div>':''}</div><div class="summary-lines"><div class="summary-line"><span>Mano de obra</span><strong>${money(totals.labor*(state.quote.hybrid?1.3:1))}</strong></div><div class="summary-line"><span>Repuestos</span><strong>${money(totals.parts)}</strong></div><div class="summary-line total"><span>Total estimado</span><strong>${money(totals.labor*(state.quote.hybrid?1.3:1)+totals.parts)}</strong></div></div><button class="button primary" style="width:100%" data-action="preview-quote">Ver cotización</button><button class="button" style="width:100%;margin-top:8px" data-action="save-quote">Guardar borrador</button></section><section class="card" style="margin-top:14px"><div class="section-head"><div><h2>Pago</h2><p>Se definirá con tu padre.</p></div></div><select data-quote-field="payment"><option ${state.quote.payment==='Pendiente'?'selected':''}>Pendiente</option><option ${state.quote.payment==='Transferencia'?'selected':''}>Transferencia</option><option ${state.quote.payment==='Efectivo'?'selected':''}>Efectivo</option></select><div class="help-text" style="margin-top:9px">En la siguiente fase podemos mostrar datos del Banco Pichincha, QR y comprobante.</div></section></aside></div>`;
}

function renderQuoteV2() {
  const totals=quoteTotals();
  const selected=selectedServices();
  const selectedP=selectedParts();
  const visibleServices=state.services.filter(s=>state.quoteServiceFilter==='Todos'||s.category===state.quoteServiceFilter).slice(0,8);
  const cats=['Todos', ...new Set(state.services.map(s=>s.category))];
  const laborLabel=state.settings.laborRate ? money(state.settings.laborRate) : 'por definir';
  return pageHeading('Paso 1 de 4','Nueva cotización','Completa lo necesario y luego pulsa “Ver cotización”.','<button class="button ghost" data-action="reset-quote">Limpiar</button>')+
  `<div class="quote-layout"><div>
    <section class="card"><div class="step-title"><span class="step-number">1</span><div><h2>Cliente y carro</h2><div class="help-text">Estos datos aparecerán en el PDF y en el enlace del cliente.</div></div></div><div class="form-grid"><div class="field"><label>Nombre del cliente</label><input data-quote-field="client" value="${escapeHtml(state.quote.client)}" placeholder="Nombre del cliente"></div><div class="field"><label>WhatsApp</label><input data-quote-field="whatsapp" value="${escapeHtml(state.quote.whatsapp)}" placeholder="09 9999 9999"></div><div class="field full"><label>Dirección (opcional)</label><input data-quote-field="address" value="${escapeHtml(state.quote.address)}" placeholder="Calle y ciudad"></div></div>
    <div class="step-title" style="margin-top:22px"><span class="step-number">2</span><div><h2>Datos del carro</h2><div class="help-text">Esta versión está enfocada únicamente en carros.</div></div></div><div class="form-grid" style="margin-top:14px"><div class="field full"><label>Marca, modelo y año</label><input data-quote-field="model" value="${escapeHtml(state.quote.model)}" placeholder="Ej: Chevrolet D-Max 2018"></div><div class="field"><label>Placa</label><input data-quote-field="plate" value="${escapeHtml(state.quote.plate)}" placeholder="ABC-1234"></div><div class="field"><label>Kilometraje</label><input data-quote-field="mileage" value="${escapeHtml(state.quote.mileage)}" placeholder="Ej: 85.000 km"></div></div></section>
    <section class="card" style="margin-top:18px"><div class="step-title"><span class="step-number">3</span><div><h2>¿Qué tiene el carro?</h2><div class="help-text">Escribe el diagnóstico y el trabajo que se recomienda.</div></div></div><div class="form-grid"><div class="field full"><label>Diagnóstico</label><textarea data-quote-field="diagnosis" placeholder="Ej: El motor pierde aceite por la tapa de válvulas.">${escapeHtml(state.quote.diagnosis)}</textarea></div><div class="field full"><label>Trabajo que se va a realizar</label><textarea data-quote-field="work" placeholder="Ej: Cambiar empaque, limpiar la zona y revisar fugas.">${escapeHtml(state.quote.work)}</textarea></div><div class="field"><label>Fecha estimada de entrega</label><input data-quote-field="deliveryDate" type="date" value="${escapeHtml(state.quote.deliveryDate)}"></div><div class="field"><label>Garantía / recomendación</label><input data-quote-field="warranty" value="${escapeHtml(state.quote.warranty)}" placeholder="Ej: 3 meses o 5.000 km"></div></div></section>
    <section class="card" style="margin-top:18px"><div class="step-title"><span class="step-number">4</span><div><h2>Servicios y repuestos</h2><div class="help-text">Toca lo que vas a usar. Si no está en la lista, puedes escribirlo en las notas.</div></div></div><div class="category-tabs">${cats.map(c=>`<button class="filter-button ${state.quoteServiceFilter===c?'active':''}" data-quote-category="${c}">${c}</button>`).join('')}</div><div class="catalog-grid">${visibleServices.length?visibleServices.map(s=>`<button class="catalog-item ${state.quote.serviceIds.includes(s.id)?'selected':''}" data-service-id="${s.id}"><div class="catalog-icon">${s.icon}</div><div class="catalog-name">${escapeHtml(s.name)}</div><div class="catalog-meta">${s.hours} h · valor por definir</div></button>`).join(''):'<div class="empty">Aún no hay servicios. Puedes agregarlos desde Catálogo.</div>'}</div></section>
    <section class="card" style="margin-top:18px"><div class="step-title"><span class="step-number">4</span><div><h2>Repuestos</h2><div class="help-text">Selecciona los repuestos que usarás en el carro.</div></div></div><div class="catalog-grid">${state.parts.length?state.parts.slice(0,6).map(p=>`<button class="catalog-item ${selectedP.some(i=>i.id===p.id)?'selected':''}" data-part-id="${p.id}" ${p.stock===0?'disabled':''}><div class="catalog-icon">${p.stock===0?'⛔':'🔩'}</div><div class="catalog-name">${escapeHtml(p.name)}</div><div class="catalog-meta">Stock: ${p.stock}</div></button>`).join(''):'<div class="empty">Aún no hay repuestos en el catálogo.</div>'}</div><button class="button ghost" style="margin-top:12px" data-view-action="parts">Administrar catálogo de repuestos →</button></section>
    <section class="card" style="margin-top:18px"><div class="field"><label>Notas adicionales para el cliente</label><textarea data-quote-field="notes" placeholder="Ej: El precio puede variar si aparecen daños adicionales.">${escapeHtml(state.quote.notes)}</textarea></div></section>
  </div><aside class="quote-side"><section class="card"><div class="section-head"><div><h2>Resumen</h2><p>${selected.length+selectedP.length} conceptos agregados</p></div><span class="status draft">Borrador</span></div><div class="quote-items">${selected.map(s=>`<div class="quote-item"><div class="quote-item-info"><div class="quote-item-name">${escapeHtml(s.name)}</div><div class="quote-item-meta">${s.hours} h de mano de obra</div></div><div class="quote-item-right"><strong>Por definir</strong><button class="remove-item" data-remove-service="${s.id}">×</button></div></div>`).join('')}${selectedP.map(item=>`<div class="quote-item"><div class="quote-item-info"><div class="quote-item-name">${escapeHtml(item.part.name)}</div><div class="quote-item-meta">${item.quantity} unidad(es)</div></div><div class="quote-item-right"><strong>Por definir</strong><button class="remove-item" data-remove-part="${item.id}">×</button></div></div>`).join('')}${!selected.length&&!selectedP.length?'<div class="empty">Todavía no agregas servicios ni repuestos.</div>':''}</div><div class="summary-lines"><div class="summary-line"><span>Mano de obra</span><strong>${money(totals.labor)}</strong></div><div class="summary-line"><span>Repuestos</span><strong>${money(totals.parts)}</strong></div><div class="summary-line total"><span>Total estimado</span><strong>${money(totals.total)}</strong></div></div><button class="button primary" style="width:100%" data-action="preview-quote">Ver cotización</button><button class="button" style="width:100%;margin-top:8px" data-action="save-quote">Guardar borrador</button></section><section class="card" style="margin-top:14px"><div class="section-head"><div><h2>Pago</h2><p>Se definirá con tu padre.</p></div></div><select data-quote-field="payment"><option ${state.quote.payment==='Pendiente'?'selected':''}>Pendiente</option><option ${state.quote.payment==='Transferencia'?'selected':''}>Transferencia</option><option ${state.quote.payment==='Efectivo'?'selected':''}>Efectivo</option></select><div class="help-text" style="margin-top:9px">En la siguiente fase podemos mostrar datos del Banco Pichincha, QR y comprobante.</div></section></aside></div>`;
}

function renderServicesV2() {
  const cats=['Todos', ...new Set(state.services.map(s=>s.category))];
  const visible=state.services.filter(s=>state.servicesFilter==='Todos'||s.category===state.servicesFilter);
  return pageHeading('Catálogo','Servicios para carros','Agrega los trabajos que realiza el taller. Los valores se pueden definir después.','<button class="button primary" data-action="new-service">+ Nuevo servicio</button>')+
  `<section class="card"><div class="toolbar"><div class="filter-row">${cats.map(c=>`<button class="filter-button ${state.servicesFilter===c?'active':''}" data-service-filter="${c}">${c}</button>`).join('')}</div><span class="help-text">${visible.length} servicios</span></div><div class="table-wrap"><table><thead><tr><th>Servicio</th><th>Categoría</th><th>Aplicación</th><th>Tiempo</th><th></th></tr></thead><tbody>${visible.map(s=>`<tr><td><strong>${s.icon} ${escapeHtml(s.name)}</strong></td><td>${escapeHtml(s.category)}</td><td>Carros</td><td>${s.hours} h</td><td><button class="button" data-edit-service="${s.id}">Editar</button></td></tr>`).join('')}</tbody></table></div>${!visible.length?'<div class="empty">Aún no hay servicios registrados.</div>':''}</section>`;
}

function renderServices() {
  const cats=['Todos', ...new Set(state.services.map(s=>s.category))];
  const visible=state.services.filter(s=>state.servicesFilter==='Todos'||s.category===state.servicesFilter);
  return pageHeading('Catálogo','Servicios del taller','Define tiempos estándar y precios de mano de obra para cotizar más rápido.','<button class="button primary" data-action="new-service">+ Nuevo servicio</button>')+
  `<section class="card"><div class="toolbar"><div class="filter-row">${cats.map(c=>`<button class="filter-button ${state.servicesFilter===c?'active':''}" data-service-filter="${c}">${c}</button>`).join('')}</div><span class="help-text">${visible.length} servicios</span></div><div class="table-wrap"><table><thead><tr><th>Servicio</th><th>Categoría</th><th>Vehículos</th><th>Tiempo</th><th>Precio mano de obra</th><th></th></tr></thead><tbody>${visible.map(s=>`<tr><td><strong>${s.icon} ${escapeHtml(s.name)}</strong></td><td>${escapeHtml(s.category)}</td><td>${s.vehicles.join(', ')}</td><td>${s.hours} h</td><td><strong>${money(s.hours*state.settings.laborRate)}</strong></td><td><button class="button" data-edit-service="${s.id}">Editar</button></td></tr>`).join('')}</tbody></table></div></section>`;
}

function renderPartsV2() {
  const visible=state.parts.filter(p=>(state.partsFilter==='Todos'||p.category===state.partsFilter)&&(p.name+' '+p.brand+' '+p.code).toLowerCase().includes(state.partsSearch.toLowerCase()));
  const cats=['Todos', ...new Set(state.parts.map(p=>p.category))];
  return pageHeading('Inventario','Repuestos para carros','Guarda las fotos y el stock de cada repuesto.','<button class="button primary" data-action="new-part">+ Agregar repuesto</button>')+
  `<div class="toolbar"><div class="search-wrap"><span class="search-icon">⌕</span><input id="parts-search" value="${escapeHtml(state.partsSearch)}" placeholder="Buscar repuesto, marca o código..."></div><div class="filter-row">${cats.map(c=>`<button class="filter-button ${state.partsFilter===c?'active':''}" data-parts-filter="${c}">${c}</button>`).join('')}</div></div><div class="parts-grid">${visible.map(p=>`<article class="card part-card"><div class="part-photo" data-zoom-image="${imageUrl(p.image)}" data-zoom-title="${escapeHtml(p.name)}"><img src="${imageUrl(p.image)}" alt="${escapeHtml(p.name)}"><span class="zoom-hint">⌕ Zoom</span></div><div class="part-body"><div class="part-top"><div><div class="part-title">${escapeHtml(p.name)}</div><div class="part-brand">${escapeHtml(p.brand)}${p.code?` · ${escapeHtml(p.code)}`:''}</div></div></div><div class="part-meta"><span>Carro</span><span class="stock ${p.stock<=p.min?'low':''} ${p.stock===0?'out':''}">${p.stock===0?'Agotado':`${p.stock} en stock`}</span></div><div class="part-actions"><button class="button" data-adjust-stock="${p.id}" data-delta="-1">−</button><button class="button" data-edit-part="${p.id}">Editar</button><button class="button" data-delete-part="${p.id}">Borrar</button><button class="button" data-adjust-stock="${p.id}" data-delta="1">+</button></div></div></article>`).join('')}</div>${!visible.length?'<div class="card empty">Aún no hay repuestos registrados.</div>':''}`;
}

function renderParts() {
  const visible=state.parts.filter(p=>(state.partsFilter==='Todos'||p.category===state.partsFilter)&&(p.name+' '+p.brand+' '+p.code).toLowerCase().includes(state.partsSearch.toLowerCase()));
  const cats=['Todos', ...new Set(state.parts.map(p=>p.category))];
  return pageHeading('Inventario','Repuestos y fotografías','Consulta precios, stock y fotos ampliables desde el celular.','<button class="button primary" data-action="new-part">+ Agregar repuesto</button>')+
  `<div class="toolbar"><div class="search-wrap"><span class="search-icon">⌕</span><input id="parts-search" value="${escapeHtml(state.partsSearch)}" placeholder="Buscar repuesto, marca o código..."></div><div class="filter-row">${cats.map(c=>`<button class="filter-button ${state.partsFilter===c?'active':''}" data-parts-filter="${c}">${c}</button>`).join('')}</div></div><div class="parts-grid">${visible.map(p=>`<article class="card part-card"><div class="part-photo" data-zoom-image="${p.image}" data-zoom-title="${escapeHtml(p.name)}"><img src="${p.image}" alt="${escapeHtml(p.name)}"><span class="zoom-hint">⌕ Zoom</span></div><div class="part-body"><div class="part-top"><div><div class="part-title">${escapeHtml(p.name)}</div><div class="part-brand">${escapeHtml(p.brand)} · ${escapeHtml(p.code)}</div></div><div class="part-price">${money(p.price)}</div></div><div class="part-meta"><span>Costo ${money(p.cost)}</span><span class="stock ${p.stock<=p.min?'low':''} ${p.stock===0?'out':''}">${p.stock===0?'Agotado':`${p.stock} en stock`}</span></div><div class="part-actions"><button class="button" data-adjust-stock="${p.id}" data-delta="-1">−</button><button class="button" data-edit-part="${p.id}">Editar</button><button class="button" data-adjust-stock="${p.id}" data-delta="1">+</button></div></div></article>`).join('')}</div>${!visible.length?'<div class="card empty">No encontramos repuestos con esos filtros.</div>':''}`;
}

function jobStatusLabel(status) { return ({received:'Recibido',diagnosis:'Diagnosticando',progress:'En reparación',ready:'Listo para entregar',delivered:'Entregado'})[status] || status; }

function renderJobsV2() {
  const q=(state.jobsSearch||'').toLowerCase();
  const filter=state.jobsFilter||'Todos';
  const dateFilter=state.jobsDate||'';
  const visible=state.jobs.filter(j=>(filter==='Todos'||jobStatusLabel(j.status)===filter)&&(!dateFilter||j.dateKey===dateFilter)&&(j.id+' '+j.client+' '+j.vehicle+' '+j.assigned).toLowerCase().includes(q));
  const statuses=['Todos','Recibido','Diagnosticando','En reparación','Listo para entregar','Entregado'];
  return pageHeading('Seguimiento','Trabajos y bitácora','Consulta el avance de cada carro y filtra las entradas por fecha.','<button class="button primary" data-action="new-job">+ Nuevo trabajo</button>')+
  `<section class="card"><div class="toolbar"><div class="search-wrap"><span class="search-icon">⌕</span><input id="jobs-search" value="${escapeHtml(state.jobsSearch||'')}" placeholder="Buscar por cliente, carro u orden..."></div><div class="date-filter"><label for="jobs-date">Fecha</label><input id="jobs-date" type="date" value="${escapeHtml(dateFilter)}"><button class="button ghost" data-action="clear-job-date">Limpiar fecha</button></div></div><div class="filter-row" style="margin-bottom:16px">${statuses.map(s=>`<button class="filter-button ${(filter===s)?'active':''}" data-job-filter="${s}">${s}</button>`).join('')}</div><div class="job-grid">${visible.map(j=>`<article class="card job-card">${j.cover?`<div class="job-cover"><img src="${imageUrl(j.cover)}" alt="Foto de ${escapeHtml(j.vehicle)}"></div>`:'<div class="job-cover job-cover-empty">🚗</div>'}<div class="job-card-head"><div><div class="eyebrow">${escapeHtml(j.id)}</div><h2>${escapeHtml(j.client)}</h2><p>${escapeHtml(j.vehicle)}</p></div><span class="status ${j.status}">${jobStatusLabel(j.status)}</span></div><div class="job-meta"><span>Responsable: <strong>${escapeHtml(j.assigned)}</strong></span><span>${escapeHtml(j.date)}</span></div><div class="job-update"><strong>Última actualización</strong><span>${escapeHtml(j.updated)}</span></div><button class="button primary" data-view-job="${j.id}">Ver bitácora</button></article>`).join('')}</div>${!visible.length?'<div class="empty">Aún no hay bitácoras para mostrar con estos filtros.</div>':''}</section>`;
}

function renderJobs() {
  const q=(state.jobsSearch||'').toLowerCase();
  const filter=state.jobsFilter||'Todos';
  const visible=state.jobs.filter(j=>(filter==='Todos'||jobStatusLabel(j.status)===filter)&&(j.id+' '+j.client+' '+j.vehicle+' '+j.assigned).toLowerCase().includes(q));
  const statuses=['Todos','Recibido','Diagnosticando','En reparación','Listo para entregar','Entregado'];
  return pageHeading('Seguimiento','Trabajos y bitácora','Registra el avance de cada vehículo y comparte después solo lo que corresponde a cada cliente.','<button class="button primary" data-action="new-job">+ Nuevo trabajo</button>')+
  `<section class="card"><div class="toolbar"><div class="search-wrap"><span class="search-icon">⌕</span><input id="jobs-search" value="${escapeHtml(state.jobsSearch||'')}" placeholder="Buscar por cliente, vehículo u orden..."></div><div class="filter-row">${statuses.map(s=>`<button class="filter-button ${(filter===s)?'active':''}" data-job-filter="${s}">${s}</button>`).join('')}</div></div><div class="job-grid">${visible.map(j=>`<article class="card job-card"><div class="job-card-head"><div><div class="eyebrow">${escapeHtml(j.id)}</div><h2>${escapeHtml(j.client)}</h2><p>${escapeHtml(j.vehicle)}</p></div><span class="status ${j.status}">${jobStatusLabel(j.status)}</span></div><div class="job-meta"><span>Responsable: <strong>${escapeHtml(j.assigned)}</strong></span><span>${escapeHtml(j.date)}</span></div><div class="job-update"><strong>Última actualización</strong><span>${escapeHtml(j.updated)}</span></div><button class="button primary" data-view-job="${j.id}">Ver bitácora</button></article>`).join('')}</div>${!visible.length?'<div class="empty">No encontramos trabajos con esos filtros.</div>':''}</section>`;
}

function renderHistory() {
  return pageHeading('Seguimiento','Historial de cotizaciones','Todo lo que envíes por WhatsApp o conviertas en PDF queda organizado aquí.','<button class="button primary" data-view-action="quote">+ Nueva cotización</button>')+
  `<section class="card"><div class="toolbar"><div class="search-wrap"><span class="search-icon">⌕</span><input id="history-search" placeholder="Buscar por cliente, vehículo o número..."></div><div class="filter-row"><button class="filter-button active">Todas</button><button class="filter-button">Pendientes</button><button class="filter-button">Pagadas</button></div></div><div class="table-wrap"><table><thead><tr><th>Número</th><th>Cliente</th><th>Vehículo</th><th>Fecha</th><th>Total</th><th>Estado</th><th>Pago</th></tr></thead><tbody id="history-body">${state.history.map(row=>`<tr><td><strong>${escapeHtml(row.id)}</strong></td><td>${escapeHtml(row.client)}</td><td>${escapeHtml(row.vehicle)}</td><td>${escapeHtml(row.date)}</td><td><strong>${money(row.total)}</strong></td><td><span class="status ${row.status}">${statusLabel(row.status)}</span></td><td>${escapeHtml(row.payment)}</td></tr>`).join('')}</tbody></table></div></section>`;
}

function renderSettings() {
  const s=state.settings;
  return pageHeading('Configuración','Datos de Talleres Tutillo','Estos datos aparecerán en el PDF, WhatsApp y las futuras opciones de pago.','<button class="button primary" data-action="save-settings">Guardar cambios</button>')+
  `<div class="settings-sections"><section class="card setting-card"><div class="section-head"><div><h2>Datos del taller</h2><p>Identidad que verá el cliente.</p></div></div><div class="form-grid"><div class="field full"><label>Nombre del taller</label><input data-setting="workshop" value="${escapeHtml(s.workshop)}"></div><div class="field"><label>Teléfono / WhatsApp</label><input data-setting="phone" value="${escapeHtml(s.phone)}"></div><div class="field"><label>Ciudad / país</label><input data-setting="city" value="${escapeHtml(s.city)}"></div><div class="field full"><label>Dirección</label><input data-setting="address" value="${escapeHtml(s.address)}" placeholder="Dirección del taller"></div><div class="field full"><label>RUC / identificación fiscal (opcional)</label><input data-setting="taxId" value="${escapeHtml(s.taxId)}"></div></div></section><section class="card setting-card"><div class="section-head"><div><h2>Precios y pagos</h2><p>Base para todos los cálculos.</p></div></div><div class="form-grid"><div class="field"><label>Moneda</label><select data-setting="currency"><option selected>USD · Dólar</option></select></div><div class="field"><label>Hora técnica</label><input type="number" data-setting="laborRate" value="${s.laborRate}" min="0" step="0.5"></div><div class="field"><label>Margen en materiales (%)</label><input type="number" data-setting="margin" value="${s.margin}" min="0" step="1"></div><div class="field"><label>Banco para transferencias</label><input data-setting="bank" value="${escapeHtml(s.bank)}"></div><div class="field"><label>Titular de la cuenta</label><input data-setting="accountHolder" value="${escapeHtml(s.accountHolder)}"></div><div class="field"><label>Tipo de cuenta</label><input data-setting="accountType" value="${escapeHtml(s.accountType)}"></div><div class="field full"><label>Datos de cuenta (prototipo)</label><input data-setting="account" value="${escapeHtml(s.account)}" placeholder="No uses datos reales en este prototipo"></div></div><div class="payment-note"><strong>QR de pago</strong><span>La zona de pagos ya está preparada para mostrar el QR de Banco Pichincha. El archivo real se cargará después de confirmar que quieres publicarlo.</span></div></section><section class="card setting-card"><div class="section-head"><div><h2>Sincronización</h2><p>Preparado para usar el taller desde varios dispositivos.</p></div></div><div class="toggle-row"><div><strong>Sincronizar en la nube</strong><div class="help-text">En este prototipo se simula con almacenamiento local.</div></div><label class="switch"><input type="checkbox" data-setting="sync" ${s.sync?'checked':''}><span class="slider"></span></label></div><div class="toggle-row"><div><strong>Guardar comprobantes</strong><div class="help-text">Permite adjuntar evidencia de transferencia.</div></div><label class="switch"><input type="checkbox" checked><span class="slider"></span></label></div></section><section class="card setting-card"><div class="section-head"><div><h2>Próximas mejoras</h2><p>Ideas para la siguiente versión.</p></div></div><ul class="help-text" style="line-height:2"><li>Inicio de sesión para administrador y clientes.</li><li>Base de datos sincronizada en la nube.</li><li>Fotos reales de repuestos y zoom.</li><li>Comprobante y confirmación manual de pagos.</li><li>PDF con logo y datos de Talleres Tutillo.</li></ul></section></div>`;
}

function bindContentEvents() {
  document.querySelectorAll('[data-view-action]').forEach(el=>el.onclick=()=>setView(el.dataset.viewAction));
  document.querySelectorAll('[data-quote-field]').forEach(el=>{ const field=el.dataset.quoteField; const event=el.type==='checkbox'?'change':'input'; el.addEventListener(event,()=>{ state.quote[field]=el.type==='checkbox'?el.checked:el.value; saveState(); if(field==='payment') render(); }); });
  document.querySelectorAll('[data-vehicle]').forEach(el=>el.onclick=()=>{ state.quote.vehicleType=el.dataset.vehicle; saveState(); render(); });
  document.querySelectorAll('[data-quote-category]').forEach(el=>el.onclick=()=>{ state.quoteServiceFilter=el.dataset.quoteCategory; render(); });
  document.querySelectorAll('[data-service-id]').forEach(el=>el.onclick=()=>{ const id=el.dataset.serviceId; state.quote.serviceIds=state.quote.serviceIds.includes(id)?state.quote.serviceIds.filter(x=>x!==id):[...state.quote.serviceIds,id]; saveState(); render(); });
  document.querySelectorAll('[data-part-id]').forEach(el=>el.onclick=()=>{ const id=el.dataset.partId; const existing=state.quote.parts.find(x=>x.id===id); if(existing) state.quote.parts=state.quote.parts.filter(x=>x.id!==id); else state.quote.parts.push({id,quantity:1,price:state.parts.find(p=>p.id===id).price}); saveState(); render(); });
  document.querySelectorAll('[data-remove-service]').forEach(el=>el.onclick=()=>{ state.quote.serviceIds=state.quote.serviceIds.filter(id=>id!==el.dataset.removeService); saveState(); render(); });
  document.querySelectorAll('[data-remove-part]').forEach(el=>el.onclick=()=>{ state.quote.parts=state.quote.parts.filter(item=>item.id!==el.dataset.removePart); saveState(); render(); });
  document.querySelectorAll('[data-zoom-image]').forEach(el=>el.onclick=()=>openImageModal(el.dataset.zoomImage,el.dataset.zoomTitle));
  document.querySelectorAll('[data-parts-filter]').forEach(el=>el.onclick=()=>{state.partsFilter=el.dataset.partsFilter; render();});
  document.querySelectorAll('[data-service-filter]').forEach(el=>el.onclick=()=>{state.servicesFilter=el.dataset.serviceFilter; render();});
  $('#parts-search')?.addEventListener('input', e=>{state.partsSearch=e.target.value; render(); const input=$('#parts-search'); input.focus(); input.setSelectionRange(input.value.length,input.value.length);});
  document.querySelectorAll('[data-adjust-stock]').forEach(el=>el.onclick=()=>{ const p=state.parts.find(x=>x.id===el.dataset.adjustStock); p.stock=Math.max(0,p.stock+Number(el.dataset.delta)); saveState(); showToast('Stock actualizado'); render(); });
  document.querySelectorAll('[data-edit-part]').forEach(el=>el.onclick=()=>openPartModalV2(el.dataset.editPart));
  document.querySelectorAll('[data-delete-part]').forEach(el=>el.onclick=()=>{ const part=state.parts.find(x=>x.id===el.dataset.deletePart); if(!part||!window.confirm(`¿Borrar el repuesto "${part.name}"?`)) return; state.parts=state.parts.filter(x=>x.id!==part.id); state.quote.parts=state.quote.parts.filter(x=>x.id!==part.id); saveState(); render(); showToast('Repuesto borrado'); });
  document.querySelectorAll('[data-edit-service]').forEach(el=>el.onclick=()=>openServiceModalV2(el.dataset.editService));
  document.querySelectorAll('[data-job-filter]').forEach(el=>el.onclick=()=>{state.jobsFilter=el.dataset.jobFilter; render();});
  document.querySelectorAll('[data-view-job]').forEach(el=>el.onclick=()=>openJobModalV2(el.dataset.viewJob));
  $('#history-search')?.addEventListener('input', e=>{const q=e.target.value.toLowerCase(); document.querySelectorAll('#history-body tr').forEach(row=>row.hidden=!row.textContent.toLowerCase().includes(q));});
  $('#jobs-search')?.addEventListener('input', e=>{state.jobsSearch=e.target.value; render(); const input=$('#jobs-search'); input.focus(); input.setSelectionRange(input.value.length,input.value.length);});
  $('#jobs-date')?.addEventListener('change', e=>{state.jobsDate=e.target.value; saveState(); render();});
  $('#modal-backdrop')?.addEventListener('click', e=>{if(e.target.id==='modal-backdrop') closeModal();});
  document.querySelectorAll('[data-action]').forEach(el=>el.onclick=()=>handleAction(el.dataset.action));
  document.querySelectorAll('[data-setting]').forEach(el=>{ const key=el.dataset.setting; const event=el.type==='checkbox'?'change':'input'; el.addEventListener(event,()=>{state.settings[key]=el.type==='checkbox'?el.checked:el.value;}); });
}

function handleAction(action) {
  if(action==='reset-quote'){ state.quote=structuredClone(initialState.quote); saveState(); render(); showToast('Cotización limpiada'); }
  if(action==='clear-job-date'){ state.jobsDate=''; saveState(); render(); }
  if(action==='save-settings'){ saveState(); showToast('Configuración guardada'); }
  if(action==='save-quote'){ saveQuoteAsJob(); }
  if(action==='preview-quote') openQuoteModal();
  if(action==='new-part') openPartModalV2();
  if(action==='new-service') openServiceModalV2();
  if(action==='new-job') openJobModalV2();
  if(action==='toggle-theme'){ document.documentElement.classList.toggle('dark-off'); showToast('Tema actualizado'); }
  if(action==='show-profile') showToast('Perfil administrador · prototipo');
}

function openModal(html, extra='') { const backdrop=$('#modal-backdrop'), modal=$('#modal'); modal.className=`modal ${extra}`; modal.innerHTML=html; backdrop.hidden=false; modal.querySelectorAll('[data-close]').forEach(el=>el.addEventListener('click',closeModal)); }
function closeModal(){ $('#modal-backdrop').hidden=true; $('#modal').innerHTML=''; }
function openImageModal(src,title){ openModal(`<button class="modal-close" data-close aria-label="Cerrar">×</button><img src="${src}" alt="${escapeHtml(title)}"><div class="help-text" style="padding:8px 4px">${escapeHtml(title)} · vista ampliada</div>`,'modal-image'); }

function saveQuoteAsJob(){
  const totals=quoteTotals();
  const total=totals.total;
  const client=state.quote.client.trim()||'Cliente sin nombre';
  const vehicle=[state.quote.model,state.quote.plate].filter(Boolean).join(' · ')||state.quote.vehicleType;
  const next=state.history.reduce((max,row)=>Math.max(max,Number(String(row.id).replace(/\D/g,''))||0),0)+1;
  const id=`TT-${String(next).padStart(4,'0')}`;
  const jobId=`OT-${String(next).padStart(4,'0')}`;
  const date=new Intl.DateTimeFormat('es-EC',{day:'2-digit',month:'short',year:'numeric'}).format(new Date());
  state.history.unshift({id,client,vehicle,total,status:'draft',date,payment:state.quote.payment});
  state.jobs.unshift({id:jobId,client,vehicle,status:'received',assigned:'Por asignar',date,dateKey:new Date().toISOString().slice(0,10),cover:'',updated:'Borrador creado; pendiente de inspección inicial.',events:[{date:`${date} · ahora`,title:'Trabajo creado',detail:'Se guardó una nueva cotización como borrador.'}]});
  saveState(); state.view='jobs'; render(); showToast(`${jobId} guardado en trabajos`);
}

function openJobModalV2(id=''){
  const existing=id?state.jobs.find(j=>j.id===id):null;
  const job=existing||{id:'',client:'',vehicle:'',status:'received',assigned:'Por asignar',dateKey:new Date().toISOString().slice(0,10),updated:'',cover:'',events:[]};
  const timeline=job.events?.length?job.events.map(e=>`<div class="timeline-item"><div class="timeline-dot"></div><div><strong>${escapeHtml(e.title)}</strong><div class="mini-meta">${escapeHtml(e.date)}</div><p>${escapeHtml(e.detail)}</p></div></div>`).join(''):'<div class="empty">Todavía no hay actualizaciones.</div>';
  const cover=job.cover||'';
  openModal(`<div class="modal-head"><div><div class="eyebrow">${id?'Bitácora del carro':'Nueva bitácora'}</div><h2>${id?escapeHtml(job.id):'Registrar carro'}</h2><div class="help-text">Guarda el estado, una foto de portada y las notas del trabajo.</div></div><button class="modal-close" data-close>×</button></div><form id="job-form-v2"><div class="form-grid"><div class="field"><label>Cliente</label><input name="client" required value="${escapeHtml(job.client)}" placeholder="Nombre del cliente"></div><div class="field"><label>Carro</label><input name="vehicle" required value="${escapeHtml(job.vehicle)}" placeholder="Marca, modelo y año"></div><div class="field"><label>Estado</label><select name="status">${[['received','Recibido'],['diagnosis','Diagnosticando'],['progress','En reparación'],['ready','Listo para entregar'],['delivered','Entregado']].map(([v,l])=>`<option value="${v}" ${job.status===v?'selected':''}>${l}</option>`).join('')}</select></div><div class="field"><label>Responsable</label><input name="assigned" value="${escapeHtml(job.assigned)}" placeholder="Jefe o empleado"></div><div class="field full"><label>Foto del carro</label><label class="upload-drop">📷 Selecciona una foto para la portada<input id="job-photo-input-v2" type="file" accept="image/*"></label><div class="job-photo-preview"><img id="job-preview-img-v2" src="${imageUrl(cover)||placeholderSvg('CARRO','#3b556f')}" alt="Portada del carro"></div></div><div class="field full"><label>Nueva actualización</label><textarea name="note" placeholder="Ej: Se encontró desgaste en la pastilla delantera derecha."></textarea></div></div><div class="section-head" style="margin-top:20px"><div><h3>Bitácora</h3><p>Las actualizaciones quedarán ordenadas en este trabajo.</p></div></div><div class="timeline">${timeline}</div><div class="modal-actions"><button type="button" class="button" data-close>Cancelar</button><button class="button primary">${id?'Guardar actualización':'Crear trabajo'}</button></div></form>`);
  $('#job-photo-input-v2').onchange=e=>{const file=e.target.files?.[0];if(file){const reader=new FileReader();reader.onload=ev=>{$('#job-preview-img-v2').src=ev.target.result;$('#job-preview-img-v2').dataset.newImage=ev.target.result;};reader.readAsDataURL(file);}};
  $('#job-form-v2').onsubmit=e=>{e.preventDefault(); const data=Object.fromEntries(new FormData(e.target)); const now=new Intl.DateTimeFormat('es-EC',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date()); const note=data.note.trim(); const newCover=$('#job-preview-img-v2').dataset.newImage||job.cover||''; if(id){job.client=data.client;job.vehicle=data.vehicle;job.status=data.status;job.assigned=data.assigned;job.cover=newCover;job.dateKey=job.dateKey||new Date().toISOString().slice(0,10);job.updated=note||`Estado actualizado a ${jobStatusLabel(data.status)}.`;if(note)job.events.unshift({date:now,title:jobStatusLabel(data.status),detail:note});state.jobs=state.jobs.map(x=>x.id===id?job:x);}else{const next=state.jobs.reduce((max,row)=>Math.max(max,Number(String(row.id).replace(/\D/g,''))||0),0)+1;const newJob={id:`OT-${String(next).padStart(4,'0')}`,client:data.client,vehicle:data.vehicle,status:data.status,assigned:data.assigned||'Por asignar',date:now.split(',')[0],dateKey:new Date().toISOString().slice(0,10),cover:newCover,updated:note||'Trabajo registrado; pendiente de inspección inicial.',events:[{date:now,title:'Carro recibido',detail:note||'Se registró el ingreso del carro al taller.'}]};state.jobs.unshift(newJob);}saveState();closeModal();render();showToast(id?'Bitácora actualizada':'Bitácora creada');};
}

function openJobModal(id=''){
  const existing=id?state.jobs.find(j=>j.id===id):null;
  const job=existing||{id:'',client:'',vehicle:'',status:'received',assigned:'Por asignar',updated:'',events:[]};
  const timeline=job.events?.length?job.events.map(e=>`<div class="timeline-item"><div class="timeline-dot"></div><div><strong>${escapeHtml(e.title)}</strong><div class="mini-meta">${escapeHtml(e.date)}</div><p>${escapeHtml(e.detail)}</p></div></div>`).join(''):'<div class="empty">Todavía no hay actualizaciones.</div>';
  openModal(`<div class="modal-head"><div><div class="eyebrow">${id?'Bitácora de trabajo':'Nuevo trabajo'}</div><h2>${id?escapeHtml(job.id):'Registrar vehículo'}</h2><div class="help-text">Actualiza el estado y deja una nota clara para el siguiente responsable.</div></div><button class="modal-close" data-close>×</button></div><form id="job-form"><div class="form-grid"><div class="field"><label>Cliente</label><input name="client" required value="${escapeHtml(job.client)}" placeholder="Nombre del cliente"></div><div class="field"><label>Vehículo</label><input name="vehicle" required value="${escapeHtml(job.vehicle)}" placeholder="Marca, modelo y año"></div><div class="field"><label>Estado</label><select name="status">${[['received','Recibido'],['diagnosis','Diagnosticando'],['progress','En reparación'],['ready','Listo para entregar'],['delivered','Entregado']].map(([v,l])=>`<option value="${v}" ${job.status===v?'selected':''}>${l}</option>`).join('')}</select></div><div class="field"><label>Responsable</label><input name="assigned" value="${escapeHtml(job.assigned)}" placeholder="Jefe o empleado"></div><div class="field full"><label>Nueva actualización</label><textarea name="note" placeholder="Ej: Se encontró desgaste en la pastilla delantera derecha."></textarea></div></div><div class="section-head" style="margin-top:20px"><div><h3>Bitácora</h3><p>El cliente podrá ver estos avances cuando conectemos el portal.</p></div></div><div class="timeline">${timeline}</div><div class="modal-actions"><button type="button" class="button" data-close>Cancelar</button><button class="button primary">${id?'Guardar actualización':'Crear trabajo'}</button></div></form>`);
  $('#job-form').onsubmit=e=>{e.preventDefault(); const data=Object.fromEntries(new FormData(e.target)); const now=new Intl.DateTimeFormat('es-EC',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date()); const note=data.note.trim(); if(id){job.client=data.client;job.vehicle=data.vehicle;job.status=data.status;job.assigned=data.assigned;job.updated=note||`Estado actualizado a ${jobStatusLabel(data.status)}.`; if(note) job.events.unshift({date:now,title:jobStatusLabel(data.status),detail:note}); state.jobs=state.jobs.map(x=>x.id===id?job:x);}else{const next=state.jobs.reduce((max,row)=>Math.max(max,Number(String(row.id).replace(/\D/g,''))||0),0)+1; const newJob={id:`OT-${String(next).padStart(4,'0')}`,client:data.client,vehicle:data.vehicle,status:data.status,assigned:data.assigned||'Por asignar',date:now.split(',')[0],updated:note||'Trabajo registrado; pendiente de inspección inicial.',events:[{date:now,title:'Vehículo recibido',detail:note||'Se registró el ingreso del vehículo al taller.'}]}; state.jobs.unshift(newJob);} saveState(); closeModal(); render(); showToast(id?'Bitácora actualizada':'Trabajo creado');};
}

function buildWhatsAppMessage() {
  const q=state.quote; const totals=quoteTotals(); const labor=totals.labor*(q.hybrid?1.3:1); const total=labor+totals.parts;
  const services=selectedServices().map(s=>`- ${s.name}`);
  const parts=selectedParts().map(item=>`- ${item.part.name} (${item.quantity} unidad(es))`);
  const payment=q.payment||'Pendiente';
  return [
    `Hola ${q.client||'cliente'}, le saluda Talleres Tutillo.`,
    '',
    'DIAGNÓSTICO Y COTIZACIÓN',
    `Carro: ${q.model||'Por especificar'}`,
    q.plate?`Placa: ${q.plate}`:'',
    q.mileage?`Kilometraje: ${q.mileage}`:'',
    q.diagnosis?`Diagnóstico: ${q.diagnosis}`:'',
    q.work?`Trabajo recomendado: ${q.work}`:'',
    services.length?`Servicios:\n${services.join('\n')}`:'',
    parts.length?`Repuestos:\n${parts.join('\n')}`:'',
    `Mano de obra: ${money(labor)}`,
    `Repuestos: ${money(totals.parts)}`,
    `TOTAL ESTIMADO: ${money(total)}`,
    q.deliveryDate?`Entrega estimada: ${new Date(`${q.deliveryDate}T12:00:00`).toLocaleDateString('es-EC')}`:'',
    q.warranty?`Garantía / recomendación: ${q.warranty}`:'',
    `Forma de pago: ${payment}`,
    payment==='Transferencia'&&state.settings.bank?`Banco: ${state.settings.bank}`:'',
    payment==='Transferencia'&&state.settings.accountHolder?`Titular: ${state.settings.accountHolder}`:'',
    payment==='Transferencia'&&state.settings.account?`Cuenta: ${state.settings.account}`:'',
    q.notes?`Notas: ${q.notes}`:'',
    '',
    'Por favor confirme si desea que realicemos el trabajo. Gracias.'
  ].filter(Boolean).join('\n');
}

function openWhatsAppMessage() {
  const message=$('#whatsapp-message')?.value || buildWhatsAppMessage();
  const raw=String(state.quote.whatsapp||'').replace(/\D/g,'');
  if(!raw){ showToast('Escribe primero el número de WhatsApp del cliente.'); return; }
  const phone=raw.startsWith('593')?raw:`593${raw.replace(/^0/,'')}`;
  window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`,'_blank','noopener');
}

function openQuoteModal(){
  const totals=quoteTotals(); const labor=totals.labor*(state.quote.hybrid?1.3:1); const total=labor+totals.parts;
  const all=[...selectedServices().map(s=>({name:s.name, detail:`Mano de obra · ${s.hours} h`, amount:s.hours*state.settings.laborRate})), ...selectedParts().map(i=>({name:i.part.name, detail:`Repuesto · ${i.quantity} unidad(es)`, amount:i.price*i.quantity}))];
  const message=buildWhatsAppMessage();
  openModal(`<div class="modal-head"><div><div class="eyebrow">Paso 4 de 4</div><h2>Revisar y enviar</h2><div class="help-text">Puedes corregir el mensaje antes de abrir WhatsApp.</div></div><button class="modal-close" data-close>×</button></div><div class="quote-preview"><div class="quote-preview-header"><div><div class="brand-name">Talleres <span>Tutillo</span></div><div class="brand-subtitle">Diagnóstico y cotización</div><div style="margin-top:12px;font-size:12px">Cliente: <strong>${escapeHtml(state.quote.client||'Sin nombre')}</strong><br>Carro: ${escapeHtml(state.quote.model||'Sin especificar')} · ${escapeHtml(state.quote.plate||'Sin placa')}</div></div><div><div style="font-size:11px;color:#596778">TOTAL</div><div class="preview-total">${money(total)}</div></div></div><table class="preview-table"><thead><tr><th>Concepto</th><th>Detalle</th><th style="text-align:right">Total</th></tr></thead><tbody>${all.length?all.map(x=>`<tr><td>${escapeHtml(x.name)}</td><td>${escapeHtml(x.detail)}</td><td style="text-align:right">${money(x.amount)}</td></tr>`).join(''):'<tr><td colspan="3">No hay servicios ni repuestos agregados.</td></tr>'}</tbody></table><div style="margin-top:15px;text-align:right;font-weight:900;font-size:18px">Total: ${money(total)}</div></div><div class="whatsapp-editor"><label for="whatsapp-message">Mensaje que recibirá el cliente</label><textarea id="whatsapp-message" rows="14">${escapeHtml(message)}</textarea><div class="help-text">Se abrirá WhatsApp con este texto listo. Tu papá solo tendrá que revisar y tocar “Enviar”.</div></div><div class="modal-actions"><button class="button" data-close>Cerrar</button><button class="button" id="copy-whatsapp-message">Copiar mensaje</button><button class="button primary" id="open-whatsapp">Abrir WhatsApp</button></div>`);
  $('#open-whatsapp').onclick=openWhatsAppMessage;
  $('#copy-whatsapp-message').onclick=async()=>{try{await navigator.clipboard.writeText($('#whatsapp-message').value);showToast('Mensaje copiado');}catch{showToast('Selecciona el texto y cópialo manualmente');}};
}

function openPartModalV2(id='') {
  const part=id?state.parts.find(p=>p.id===id):{name:'',brand:'',code:'',cost:'',price:'',stock:0,min:1,category:'Mantenimiento',image:placeholderSvg('NUEVO','#3b556f')};
  openModal(`<div class="modal-head"><div><div class="eyebrow">Inventario</div><h2>${id?'Editar repuesto':'Agregar repuesto'}</h2><div class="help-text">La IA hará una sugerencia; revisa y corrige los datos antes de guardar.</div></div><button class="modal-close" data-close>×</button></div><form id="part-form-v2" novalidate><div class="form-grid"><div class="field full"><label>Nombre del repuesto</label><input id="part-name-v2" name="name" value="${escapeHtml(part.name)}" placeholder="Ej: Pastillas de freno"></div><div class="field"><label>Marca</label><input id="part-brand-v2" name="brand" value="${escapeHtml(part.brand)}"></div><div class="field"><label>Código</label><input id="part-code-v2" name="code" value="${escapeHtml(part.code)}"></div><div class="field"><label>Costo (opcional)</label><input name="cost" type="text" inputmode="decimal" value="${part.cost}"></div><div class="field"><label>Precio (opcional)</label><input id="part-price-v2" name="price" type="text" inputmode="decimal" value="${part.price}"></div><div class="field"><label>Stock actual</label><input name="stock" type="text" inputmode="numeric" value="${part.stock}"></div><div class="field"><label>Stock mínimo</label><input name="min" type="text" inputmode="numeric" value="${part.min}"></div><div class="field"><label>Categoría</label><select name="category">${['Mantenimiento','Frenos','Suspensión','Motor','Electricidad','Climatización'].map(c=>`<option ${part.category===c?'selected':''}>${c}</option>`).join('')}</select></div><div class="field full"><label>Fotografía del repuesto</label><label class="upload-drop">📷 Seleccionar fotografía<input id="part-photo-input-v2" type="file" accept="image/*"></label><div class="photo-preview"><img id="part-preview-img-v2" src="${imageUrl(part.image)}" alt="Vista previa"></div><div class="ai-action-row"><button type="button" class="button ai-button" id="analyze-part-ai">✨ Analizar foto gratis</button><span class="help-text">Se procesa en este navegador.</span></div><div class="ai-status" id="part-ai-status" aria-live="polite"></div><div class="ai-suggestions" id="part-ai-suggestions"></div><div class="ai-ocr" id="part-ai-ocr"></div></div></div><div class="modal-actions"><button type="button" class="button" data-close>Cancelar</button><button type="submit" class="button primary">Guardar repuesto</button></div></form>`);
  const photoInput=$('#part-photo-input-v2');
  let imagePromise=Promise.resolve('');
  photoInput.onchange=e=>{const file=e.target.files?.[0];if(file){imagePromise=readCompressedImage(file);imagePromise.then(data=>{$('#part-preview-img-v2').src=data;$('#part-preview-img-v2').dataset.newImage=data;}).catch(error=>{$('#part-ai-status').textContent=error.message;});}};
  $('#analyze-part-ai').onclick=async()=>{const button=$('#analyze-part-ai');const status=$('#part-ai-status');const file=photoInput.files?.[0];if(!file){status.textContent='Selecciona una foto para analizar.';return;}if(!window.localPartAI?.analyze){status.textContent='La IA no terminó de cargar. Recarga la página e inténtalo de nuevo.';return;}button.disabled=true;status.textContent='Iniciando IA local...';try{const analysis=await window.localPartAI.analyze(file,message=>{status.textContent=message;});const results=Array.isArray(analysis)?analysis:analysis.predictions||[];const ocr=analysis.ocr||{};const top=results[0];if(top)$('#part-name-v2').value=top.label;if(ocr.brand)$('#part-brand-v2').value=ocr.brand;if(ocr.code)$('#part-code-v2').value=ocr.code;if(ocr.price)$('#part-price-v2').value=ocr.price;$('#part-ai-suggestions').innerHTML=results.slice(0,3).map(item=>`<button type="button" class="ai-suggestion" data-ai-suggestion="${escapeHtml(item.label)}"><span>${escapeHtml(item.label)}</span><small>${Math.round(item.score*100)}% aprox.</small></button>`).join('');$('#part-ai-suggestions').querySelectorAll('[data-ai-suggestion]').forEach(el=>el.onclick=()=>{$('#part-name-v2').value=el.dataset.aiSuggestion;});const detected=[ocr.brand&&`Marca: ${ocr.brand}`,ocr.code&&`Código: ${ocr.code}`,ocr.price&&`Precio leído: ${ocr.price}`].filter(Boolean);$('#part-ai-ocr').textContent=detected.length?`Texto detectado: ${detected.join(' · ')}`:'No se encontró marca, código o precio legible; puedes completarlo manualmente.';status.textContent='Sugerencia lista. Revisa y corrige los datos antes de guardar.';}catch(error){console.error('Error de IA local:',error);status.textContent=`No se pudo analizar la foto: ${error.message||'revisa la conexión y prueba otra foto'}`;}finally{button.disabled=false;}};
  $('#part-form-v2').onsubmit=async e=>{e.preventDefault();const name=$('#part-name-v2').value.trim();if(!name){$('#part-name-v2').focus();showToast('Escribe el nombre del repuesto.');return;}try{await imagePromise;}catch{return;}const data=Object.fromEntries(new FormData(e.target));const newImage=$('#part-preview-img-v2').dataset.newImage;const record={...part,...data,cost:parseUserNumber(data.cost),price:parseUserNumber(data.price),stock:parseUserNumber(data.stock),min:parseUserNumber(data.min,1),image:newImage||part.image,id:id||`p${Date.now()}`};if(id)state.parts=state.parts.map(p=>p.id===id?record:p);else state.parts.unshift(record);if(!saveState())return;closeModal();render();showToast('Repuesto guardado');};
}

function openPartModal(id='') {
  const part=id?state.parts.find(p=>p.id===id):{name:'',brand:'',code:'',cost:'',price:'',stock:0,min:1,category:'Mantenimiento',image:placeholderSvg('NUEVO', '#3b556f')};
  openModal(`<div class="modal-head"><div><div class="eyebrow">Inventario</div><h2>${id?'Editar repuesto':'Agregar repuesto'}</h2><div class="help-text">Las fotos podrán abrirse con zoom en el catálogo.</div></div><button class="modal-close" data-close>×</button></div><form id="part-form"><div class="form-grid"><div class="field full"><label>Nombre del repuesto</label><input name="name" required value="${escapeHtml(part.name)}" placeholder="Ej: Pastillas de freno"></div><div class="field"><label>Marca</label><input name="brand" value="${escapeHtml(part.brand)}"></div><div class="field"><label>Código</label><input name="code" value="${escapeHtml(part.code)}"></div><div class="field"><label>Costo</label><input name="cost" type="number" step="0.01" value="${part.cost}"></div><div class="field"><label>Precio de venta</label><input name="price" type="number" step="0.01" value="${part.price}"></div><div class="field"><label>Stock actual</label><input name="stock" type="number" value="${part.stock}"></div><div class="field"><label>Stock mínimo</label><input name="min" type="number" value="${part.min}"></div><div class="field"><label>Categoría</label><select name="category">${['Mantenimiento','Frenos','Suspensión','Motor','Electricidad','Climatización'].map(c=>`<option ${part.category===c?'selected':''}>${c}</option>`).join('')}</select></div><div class="field full"><label>Fotografía</label><label class="upload-drop">📷 Pulsa para subir una o más fotos<input id="part-photo-input" type="file" accept="image/*"></label><div class="photo-preview"><img id="part-preview-img" src="${part.image}" alt="Vista previa"></div></div></div><div class="modal-actions"><button type="button" class="button" data-close>Cancelar</button><button class="button primary">Guardar repuesto</button></div></form>`);
  $('#part-photo-input').onchange=e=>{const file=e.target.files?.[0];if(file){const reader=new FileReader();reader.onload=ev=>{$('#part-preview-img').src=ev.target.result;$('#part-preview-img').dataset.newImage=ev.target.result;};reader.readAsDataURL(file);}};
  $('#part-form').onsubmit=e=>{e.preventDefault(); const data=Object.fromEntries(new FormData(e.target)); const newImage=$('#part-preview-img').dataset.newImage; const record={...part,...data,cost:Number(data.cost||0),price:Number(data.price||0),stock:Number(data.stock||0),min:Number(data.min||0),image:newImage||part.image,id:id||`p${Date.now()}`}; if(id) state.parts=state.parts.map(p=>p.id===id?record:p); else state.parts.unshift(record); saveState(); closeModal(); render(); showToast('Repuesto guardado');};
}

function openServiceModalV2(id='') {
  const service=id?state.services.find(s=>s.id===id):{name:'',category:'Mantenimiento',hours:1,icon:'🔧',vehicles:['Carros']};
  openModal(`<div class="modal-head"><div><div class="eyebrow">Catálogo</div><h2>${id?'Editar servicio':'Nuevo servicio para carros'}</h2></div><button class="modal-close" data-close>×</button></div><form id="service-form-v2"><div class="form-grid"><div class="field full"><label>Nombre del servicio</label><input name="name" required value="${escapeHtml(service.name)}" placeholder="Ej: Cambio de aceite"></div><div class="field"><label>Categoría</label><select name="category">${['Mantenimiento','Motor','Frenos','Suspensión','Diagnóstico','Dirección','Electricidad','Climatización','Mano de obra'].map(c=>`<option ${service.category===c?'selected':''}>${c}</option>`).join('')}</select></div><div class="field"><label>Horas estándar</label><input name="hours" type="number" step="0.1" value="${service.hours}"></div><div class="field"><label>Ícono</label><input name="icon" value="${escapeHtml(service.icon)}"></div></div><div class="help-text" style="margin-top:12px">La aplicación queda establecida para carros.</div><div class="modal-actions"><button type="button" class="button" data-close>Cancelar</button><button class="button primary">Guardar servicio</button></div></form>`);
  $('#service-form-v2').onsubmit=e=>{e.preventDefault();const data=Object.fromEntries(new FormData(e.target));const record={...service,...data,hours:Number(data.hours||0),vehicles:['Carros'],id:id||`s${Date.now()}`};if(id)state.services=state.services.map(s=>s.id===id?record:s);else state.services.push(record);saveState();closeModal();render();showToast('Servicio guardado');};
}

function openServiceModal(id='') {
  const service=id?state.services.find(s=>s.id===id):{name:'',category:'Mantenimiento',hours:1,icon:'🔧',vehicles:['Automóvil']};
  openModal(`<div class="modal-head"><div><div class="eyebrow">Catálogo</div><h2>${id?'Editar servicio':'Nuevo servicio'}</h2></div><button class="modal-close" data-close>×</button></div><form id="service-form"><div class="form-grid"><div class="field full"><label>Nombre del servicio</label><input name="name" required value="${escapeHtml(service.name)}"></div><div class="field"><label>Categoría</label><select name="category">${['Mantenimiento','Motor','Frenos','Suspensión','Diagnóstico','Dirección','Electricidad','Climatización','Mano de obra'].map(c=>`<option ${service.category===c?'selected':''}>${c}</option>`).join('')}</select></div><div class="field"><label>Horas estándar</label><input name="hours" type="number" step="0.1" value="${service.hours}"></div><div class="field"><label>Ícono</label><input name="icon" value="${escapeHtml(service.icon)}"></div><div class="field full"><label>Vehículos compatibles</label><input name="vehicles" value="${escapeHtml(service.vehicles.join(', '))}" placeholder="Automóvil, Diésel"></div></div><div class="modal-actions"><button type="button" class="button" data-close>Cancelar</button><button class="button primary">Guardar servicio</button></div></form>`);
  $('#service-form').onsubmit=e=>{e.preventDefault(); const data=Object.fromEntries(new FormData(e.target)); const record={...service,...data,hours:Number(data.hours||0),vehicles:data.vehicles.split(',').map(x=>x.trim()).filter(Boolean),id:id||`s${Date.now()}`}; if(id) state.services=state.services.map(s=>s.id===id?record:s); else state.services.push(record); saveState(); closeModal(); render(); showToast('Servicio guardado');};
}

function registerOfflineApp() {
  if(!('serviceWorker' in navigator) || location.protocol==='file:') return;
  navigator.serviceWorker.register('./sw.js').catch(error=>console.warn('Modo sin conexión no disponible:',error));
}

window.addEventListener('online',()=>{ showToast('Internet disponible; sincronizando datos'); syncToCloud(); });
window.addEventListener('offline',()=>showToast('Sin internet: los cambios se guardarán en este teléfono'));
document.addEventListener('DOMContentLoaded',()=>{ registerOfflineApp(); injectSimpleStyles(); render(); syncFromCloud(); });
