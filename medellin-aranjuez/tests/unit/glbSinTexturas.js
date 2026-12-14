// GLB sin texturas para las pruebas: en Node no hay con qué decodificar las
// WebP (el GLTFLoader pide `self`), y la geometría no las necesita.
import fs from 'fs';

export function sinTexturas(file) {
  const b = fs.readFileSync(file);
  const n = b.readUInt32LE(12);
  const j = JSON.parse(b.subarray(20, 20 + n).toString());
  delete j.images; delete j.textures; delete j.samplers;
  for (const m of j.materials ?? []) { if (m.pbrMetallicRoughness) { delete m.pbrMetallicRoughness.baseColorTexture; delete m.pbrMetallicRoughness.metallicRoughnessTexture; } delete m.normalTexture; delete m.emissiveTexture; delete m.occlusionTexture; }
  j.extensionsUsed = (j.extensionsUsed ?? []).filter((e) => e !== 'EXT_texture_webp');
  let js = Buffer.from(JSON.stringify(j));
  js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const rest = b.subarray(20 + n);
  const out = Buffer.alloc(20 + js.length + rest.length);
  b.copy(out, 0, 0, 12); out.writeUInt32LE(out.length, 8); out.writeUInt32LE(js.length, 12); out.writeUInt32LE(0x4e4f534a, 16);
  js.copy(out, 20); rest.copy(out, 20 + js.length);
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.length);
}
