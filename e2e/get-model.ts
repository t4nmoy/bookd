// Copies the files of the two models from Hugging Face to .cache/models/, once.
// The end-to-end tests and tools/ read this copy, so that no test run needs Hugging Face.
import fs from 'node:fs';
import path from 'node:path';
import { MODELS, modelPath } from '../src/lib/embed/model.ts';

const ONNX_BYTES: Record<string, number> = {
  'onnx/model_quantized.onnx': 110_083_337,
  'onnx/text_model_quantized.onnx': 64_504_507,
  'onnx/vision_model_quantized.onnx': 89_117_001,
};

for (const model of MODELS) {
  const dir = path.resolve(import.meta.dirname, '../.cache/models', model.repo);
  for (const file of model.files) {
    const target = path.join(dir, file);
    if (!fs.existsSync(target)) {
      const response = await fetch(`https://huggingface.co/${modelPath(model, file)}`);
      if (!response.ok) throw new Error(`${file}: Hugging Face answered ${response.status}.`);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      // A download that stops must not leave a file that looks whole.
      fs.writeFileSync(`${target}.part`, Buffer.from(await response.arrayBuffer()));
      fs.renameSync(`${target}.part`, target);
    }
    const { size } = fs.statSync(target);
    console.log(`${size.toLocaleString('en').padStart(12)} bytes  ${model.repo}/${file}`);
    const expected = ONNX_BYTES[file];
    if (expected !== undefined && size !== expected) throw new Error(`${file} has ${size} bytes, not ${expected}.`);
  }
}
