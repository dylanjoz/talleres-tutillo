let classifierPromise;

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
    const { pipeline }=await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2');
    try {
      onStatus?.('Preparando la IA en este dispositivo...');
      return await pipeline('zero-shot-image-classification','Xenova/clip-vit-base-patch32',{device:'webgpu'});
    } catch {
      onStatus?.('Usando el modo compatible del navegador...');
      return await pipeline('zero-shot-image-classification','Xenova/clip-vit-base-patch32',{device:'wasm'});
    }
  })();
  try { return await classifierPromise; } catch(error) { classifierPromise=null; throw error; }
}

async function analyzePartImage(file,onStatus) {
  if (!file) throw new Error('Selecciona una foto primero.');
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
