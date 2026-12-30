let classifierPromise;
let ocrWorkerPromise;
const TRANSFORMERS_CDN = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.4.0';
const TESSERACT_CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.esm.min.js';

const partLabels = [
  { en:'engine gasket set', es:'Juego de empaques de motor' },
  { en:'head gasket', es:'Empaque de culata' },
  { en:'valve cover gasket', es:'Empaque de tapa de válvulas' },
  { en:'intake manifold gasket', es:'Empaque de múltiple de admisión' },
  { en:'brake pads', es:'Pastillas de freno' },
  { en:'oil filter', es:'Filtro de aceite' },
  { en:'car battery', es:'Batería de carro' },
  { en:'clutch kit', es:'Kit de embrague' },
  { en:'temperature sensor', es:'Sensor de temperatura' },
  { en:'spark plug', es:'Bujía' },
  { en:'brake disc', es:'Disco de freno' },
  { en:'shock absorber', es:'Amortiguador' },
  { en:'alternator', es:'Alternador' },
  { en:'car radiator', es:'Radiador' },
  { en:'car headlight', es:'Faro de carro' },
  { en:'unknown car part', es:'Repuesto de carro no identificado' }
];

const knownBrands = ['Motorcraft','Ford','Toyota','Chevrolet','Nissan','Hyundai','Kia','Honda','Mazda','Volkswagen','Bosch','Denso','NGK','Mann-Filter','Mahle','Fram','ACDelco','Gates','SKF'];

async function getClassifier(onStatus) {
  if (classifierPromise) return classifierPromise;
  classifierPromise=(async()=>{
    onStatus?.('Descargando el modelo gratuito por primera vez...');
    const { pipeline }=await import(TRANSFORMERS_CDN);
    onStatus?.('Preparando la IA en este dispositivo...');

    // Dejamos que Transformers.js seleccione el modo compatible. Así funciona
    // también en teléfonos o navegadores que no tienen WebGPU disponible.
    return await pipeline('zero-shot-image-classification','Xenova/clip-vit-base-patch32');
  })();
  try { return await classifierPromise; } catch(error) { classifierPromise=null; throw error; }
}

async function getOcrWorker(onStatus) {
  if (ocrWorkerPromise) return ocrWorkerPromise;
  ocrWorkerPromise=(async()=>{
    onStatus?.('Leyendo marca y código de la caja...');
    const { createWorker }=await import(TESSERACT_CDN);
    return await createWorker('eng', 1, { logger: message=>{
      if (message.status==='recognizing text' && Number.isFinite(message.progress)) onStatus?.(`Leyendo texto de la foto... ${Math.round(message.progress*100)}%`);
    }});
  })();
  try { return await ocrWorkerPromise; } catch(error) { ocrWorkerPromise=null; throw error; }
}

function extractProductDetails(text='') {
  const upper=String(text).toUpperCase();
  const brand=knownBrands.find(item=>new RegExp(`\\b${item.replace('-', '[ -]?')}\\b`, 'i').test(upper)) || '';
  const codeMatches=upper.match(/\b[A-Z]{1,5}[- ]?\d{2,6}(?:[- ]?[A-Z0-9]{1,4})?\b/g) || [];
  const codes=[...new Set(codeMatches.map(code=>code.replace(/\s+/g,'-').replace(/-+/g,'-')))].filter(code=>!/^OIL-?FILTER$/i.test(code));
  const priceMatches=upper.match(/(?:USD|US\$|\$)\s*\d+(?:[.,]\d{1,2})?/g) || [];
  const price=priceMatches[0]?.replace(/[^\d.,]/g,'').replace(',','.') || '';
  return { text:String(text).replace(/\s+/g,' ').trim(), brand, code:codes[0]||'', price };
}

function prioritizeOcrMatch(predictions, text='') {
  const upper=String(text).toUpperCase();
  const rules=[
    { terms:['HEAD GASKET','CYLINDER HEAD','EMPAQUE DE CULATA'], label:'Empaque de culata' },
    { terms:['VALVE COVER','TAPA DE VALVULAS','TAPA DE VÁLVULAS'], label:'Empaque de tapa de válvulas' },
    { terms:['INTAKE MANIFOLD','MULTIPLE DE ADMISION','MÚLTIPLE DE ADMISIÓN'], label:'Empaque de múltiple de admisión' },
    { terms:['ENGINE GASKET','GASKET SET','GASKET KIT','FULL GASKET','EMPAQUE DE MOTOR','EMPAQUES DE MOTOR'], label:'Juego de empaques de motor' },
    { terms:['OIL FILTER','FILTRO DE ACEITE'], label:'Filtro de aceite' },
    { terms:['BRAKE PAD','PASTILLA DE FRENO'], label:'Pastillas de freno' },
    { terms:['SPARK PLUG','BUJIA','BUJÍA'], label:'Bujía' }
  ];
  const match=rules.find(rule=>rule.terms.some(term=>upper.includes(term)));
  if (!match) return predictions;
  const current=predictions.find(item=>item.label===match.label);
  return [{ label:match.label, score:Math.max(current?.score || 0, 0.9) }, ...predictions.filter(item=>item.label!==match.label)].slice(0,5);
}

async function analyzePartImage(file,onStatus) {
  if (!file) throw new Error('Selecciona una foto primero.');
  if (!file.type?.startsWith('image/')) throw new Error('El archivo seleccionado no es una imagen.');
  const classifier=await getClassifier(onStatus);
  const imageUrl=URL.createObjectURL(file);
  try {
    onStatus?.('Analizando la fotografía...');
    const predictions=await classifier(imageUrl,partLabels.map(item=>item.en),{top_k:5});
    const localized=predictions.map(item=>({
      label:partLabels.find(option=>option.en===item.label)?.es||item.label,
      score:item.score
    }));
    let ocr={text:'',brand:'',code:'',price:''};
    try {
      const worker=await getOcrWorker(onStatus);
      const result=await worker.recognize(imageUrl);
      ocr=extractProductDetails(result.data?.text || '');
    } catch(error) { console.warn('No se pudo leer el texto de la foto:', error); }
    return { predictions:prioritizeOcrMatch(localized, ocr.text), ocr };
  } finally { URL.revokeObjectURL(imageUrl); }
}

window.localPartAI={ analyze:analyzePartImage };
