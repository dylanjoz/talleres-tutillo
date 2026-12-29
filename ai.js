let classifierPromise;
const TRANSFORMERS_CDN = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.4.0';

const partLabels = [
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

async function analyzePartImage(file,onStatus) {
  if (!file) throw new Error('Selecciona una foto primero.');
  if (!file.type?.startsWith('image/')) throw new Error('El archivo seleccionado no es una imagen.');
  const classifier=await getClassifier(onStatus);
  const imageUrl=URL.createObjectURL(file);
  try {
    onStatus?.('Analizando la fotografía...');
    const predictions=await classifier(imageUrl,partLabels.map(item=>item.en),{top_k:5});
    return predictions.map(item=>({
      label:partLabels.find(option=>option.en===item.label)?.es||item.label,
      score:item.score
    }));
  } finally { URL.revokeObjectURL(imageUrl); }
}

window.localPartAI={ analyze:analyzePartImage };
