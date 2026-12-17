// Shrinks the GLB that Blender exports: drops redundant keyframes, quantises normals, weights and texcoords.
//   node tools/blender/optimize_glb.mjs <in.glb> <out.glb>      (needs @gltf-transform/core, /functions, /extensions)
import { NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, resample, quantize, unpartition } from '@gltf-transform/functions';
import fs from 'node:fs';
const [src, out] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
await doc.transform(unpartition(), resample({ tolerance: 0.0008 }),
  // materials are matched by name in the game, so two that happen to look alike must stay two
  dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.MESH, PropertyType.TEXTURE, PropertyType.SKIN] }), prune(),
  // positions stay in metres: the hoodie designs (src/player/crewlook.js) are painted from rest-pose coordinates
  quantize({ pattern: /^(?!POSITION$)/, quantizeNormal: 8 }));
await io.write(out, doc);
const r = doc.getRoot();
console.log(out, (fs.statSync(out).size / 1024 | 0) + ' KB');
console.log('clips:', r.listAnimations().map((a) => a.getName()).join(', '));
console.log('materials:', r.listMaterials().map((m) => m.getName()).join(', '), '| meshes:', r.listMeshes().map((m) => m.getName()).join(', '), '| skins:', r.listSkins().length);
