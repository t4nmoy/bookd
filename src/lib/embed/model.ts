// Node also loads this file outside Vite (tools/, e2e/get-model.ts), so it imports nothing.

export interface ModelFiles {
  repo: string;
  // One commit of the repository, so that a later change of its files cannot change the vectors.
  revision: string;
  // Every file that Bookd loads.
  files: readonly string[];
}

export const TEXT_MODEL = {
  repo: 'Xenova/bge-base-en-v1.5',
  revision: '4d6cd88e18e51a5e020c2c305726d76ada9c03cf',
  files: ['config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/model_quantized.onnx'],
  dtype: 'q8',
  // The pooling that the authors of the model name.
  pooling: 'cls',
  dims: 768,
  // Stored with each vector. A change of the model, of its revision, of the pooling, of the chunks or of the text that is embedded needs a new id.
  id: 'text:bge-base-en-v1.5:q8:4d6cd88',
} as const;

// For what pictures show: it gives a picture and a text vectors that can be compared.
export const PICTURE_MODEL = {
  repo: 'Xenova/clip-vit-base-patch32',
  revision: '6b7c523703ae26e39be4b03774966f8571c7f523',
  files: [
    'config.json',
    'tokenizer.json',
    'tokenizer_config.json',
    'preprocessor_config.json',
    'onnx/text_model_quantized.onnx',
    'onnx/vision_model_quantized.onnx',
  ],
  dtype: 'q8',
  dims: 512,
  // Stored with each vector. A change of the model, of its revision or of the scaling of a picture needs a new id.
  id: 'image:clip-vit-base-patch32:q8:6b7c523',
} as const;

export const MODELS: readonly ModelFiles[] = [TEXT_MODEL, PICTURE_MODEL];

// The address of a file on the host of the models.
export const modelPath = ({ repo, revision }: ModelFiles, file: string) => `${repo}/resolve/${revision}/${file}`;

// The authors of the model ask for this text in front of a query. A passage gets nothing in front.
export const QUERY_INSTRUCTION = 'Represent this sentence for searching relevant passages: ';

const MAX_THREADS = 4;

// Several threads need a page that is cross-origin isolated.
export function threadsFor(cores: number, isolated: boolean): number {
  if (!isolated || !Number.isFinite(cores)) return 1;
  return Math.max(1, Math.min(MAX_THREADS, Math.floor(cores / 2)));
}
